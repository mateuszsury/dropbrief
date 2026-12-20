package store

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func newTestStore(t *testing.T) (*Store, *time.Time) {
	t.Helper()
	s := New(t.TempDir())
	now := time.Date(2026, 12, 20, 10, 0, 0, 0, time.Local)
	s.now = func() time.Time { return now }
	return s, &now
}

func TestSlugTransliteratesPolish(t *testing.T) {
	cases := map[string]string{
		"Błąd logowania — przycisk „Zaloguj”": "blad-logowania-przycisk-zaloguj",
		"  ":                                  "",
		"Żółć/../ęść":                         "zolc-esc",
	}
	for in, want := range cases {
		if got := Slug(in, 48); got != want {
			t.Errorf("Slug(%q) = %q, want %q", in, got, want)
		}
	}
	if got := Slug(strings.Repeat("abc ", 40), 20); len(got) > 20 || strings.HasSuffix(got, "-") {
		t.Errorf("Slug did not trim to max: %q", got)
	}
}

func TestNamesCannotEscapeTheLibrary(t *testing.T) {
	s, _ := newTestStore(t)
	for _, bad := range []string{"..", "../x", `a\b`, "C:", ".hidden", "", "x."} {
		if _, err := s.promptDir("proj", bad); err == nil {
			t.Errorf("prompt id %q accepted", bad)
		}
		if _, err := s.projectDir(bad); err == nil {
			t.Errorf("project %q accepted", bad)
		}
	}
}

func TestPromptLifecycle(t *testing.T) {
	s, now := newTestStore(t)
	if _, err := s.CreateProject("Venolio"); err != nil {
		t.Fatal(err)
	}
	m, err := s.CreatePrompt("Venolio", "Błąd logowania", `{"type":"doc"}`, "# Błąd\n")
	if err != nil {
		t.Fatal(err)
	}
	if m.ID != "2026-12-20-blad-logowania" || m.Status != StatusDraft {
		t.Fatalf("unexpected meta %+v", m)
	}
	m2, _ := s.CreatePrompt("Venolio", "Błąd logowania", "", "")
	if m2.ID != "2026-12-20-blad-logowania-2" {
		t.Fatalf("duplicate title got id %q", m2.ID)
	}

	*now = now.Add(time.Minute)
	if _, err := s.SavePrompt("Venolio", m.ID, "Nowy tytuł", StatusSent, `{"type":"doc","content":[]}`, "# v2\n"); err != nil {
		t.Fatal(err)
	}
	d, err := s.LoadPrompt("Venolio", m.ID)
	if err != nil {
		t.Fatal(err)
	}
	if d.Meta.Title != "Nowy tytuł" || d.Meta.Status != StatusSent || d.Markdown != "# v2\n" || !strings.Contains(d.Doc, "content") {
		t.Fatalf("load after save: %+v", d)
	}
	if _, err := s.SavePrompt("Venolio", m.ID, "", "", `not json`, "x"); err == nil {
		t.Fatal("invalid document JSON accepted")
	}

	list, _ := s.ListPrompts("Venolio")
	if len(list) != 2 || list[0].ID != m.ID {
		t.Fatalf("list should have the last edited prompt first: %+v", list)
	}

	if err := s.DeletePrompt("Venolio", m.ID); err != nil {
		t.Fatal(err)
	}
	list, _ = s.ListPrompts("Venolio")
	if len(list) != 1 {
		t.Fatalf("deleted prompt still listed")
	}
	trash, _ := os.ReadDir(filepath.Join(s.Root, TrashDir))
	if len(trash) != 1 {
		t.Fatalf("deleted prompt not in trash")
	}
}

func TestHistoryKeepsOldVersionsAtMostEveryFewMinutes(t *testing.T) {
	s, now := newTestStore(t)
	s.CreateProject("p")
	m, _ := s.CreatePrompt("p", "t", "", "v1")
	s.SavePrompt("p", m.ID, "", "", "", "v2")
	*now = now.Add(time.Minute)
	s.SavePrompt("p", m.ID, "", "", "", "v3")
	*now = now.Add(10 * time.Minute)
	s.SavePrompt("p", m.ID, "", "", "", "v4")
	entries, _ := os.ReadDir(filepath.Join(m.Dir, HistoryDir))
	if len(entries) != 2 {
		t.Fatalf("want 2 history versions, got %d", len(entries))
	}
}

func TestAssetsAreNumberedAndStayInside(t *testing.T) {
	s, _ := newTestStore(t)
	s.CreateProject("p")
	m, _ := s.CreatePrompt("p", "t", "", "")
	a1, err := s.SaveAsset("p", m.ID, "Zrzut ekranu.PNG", []byte("img"))
	if err != nil {
		t.Fatal(err)
	}
	if a1.Rel != "assets/01-zrzut-ekranu.png" || !a1.IsImage {
		t.Fatalf("asset 1: %+v", a1)
	}
	src := filepath.Join(t.TempDir(), "error.log")
	os.WriteFile(src, []byte("boom"), 0o644)
	a2, err := s.ImportFile("p", m.ID, src)
	if err != nil {
		t.Fatal(err)
	}
	if a2.Rel != "assets/02-error.log" || a2.IsImage || a2.Size != 4 {
		t.Fatalf("asset 2: %+v", a2)
	}
	if p, err := s.ResolveAsset("p", m.ID, a1.Rel); err != nil || p != a1.Abs {
		t.Fatalf("resolve: %v %v", p, err)
	}
	for _, bad := range []string{"../.dropbrief.json", "prompt.md", `C:\Windows\win.ini`, "assets/../../x"} {
		if _, err := s.ResolveAsset("p", m.ID, bad); err == nil {
			t.Errorf("ResolveAsset accepted %q", bad)
		}
	}
}

func TestSearchFindsTitleAndBody(t *testing.T) {
	s, _ := newTestStore(t)
	s.CreateProject("p")
	s.CreatePrompt("p", "Logowanie", "", "Przycisk Zaloguj nie reaguje na kliknięcie")
	s.CreatePrompt("p", "Inne", "", "nic")
	hits, err := s.Search("zaloguj", 10)
	if err != nil || len(hits) != 1 || !strings.Contains(hits[0].Snippet, "Zaloguj") {
		t.Fatalf("search: %+v %v", hits, err)
	}
	hits, _ = s.Search("inne", 10)
	if len(hits) != 1 {
		t.Fatalf("title search: %+v", hits)
	}
}
