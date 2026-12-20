// Package settings keeps Dropbrief preferences in %APPDATA%\Dropbrief\settings.json.
package settings

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
)

type Settings struct {
	RootDir       string   `json:"rootDir"`
	Language      string   `json:"language"` // "pl" or "en"
	Theme         string   `json:"theme"`    // "dark", "light" or "system"
	IncludeHeader bool     `json:"includeHeader"`
	CopyTemplate  string   `json:"copyTemplate"`
	EditorWidth   string   `json:"editorWidth"` // "narrow" or "wide"
	LastProject   string   `json:"lastProject"`
	OpenTabs      []string `json:"openTabs"` // "project/id"
	ActiveTab     string   `json:"activeTab"`
	SidebarWidth  int      `json:"sidebarWidth"`
}

const (
	CopyTemplatePL = "Przeczytaj plik {path} i wykonaj opisane w nim zadanie. Obejrzyj wszystkie obrazy, do których prowadzi."
	CopyTemplateEN = "Read {path} and do the task it describes. Look at every image it links to."
)

// Dir is %APPDATA%\Dropbrief, or DROPBRIEF_CONFIG_DIR when set (handy for tests and portable use).
func Dir() (string, error) {
	if d := os.Getenv("DROPBRIEF_CONFIG_DIR"); d != "" {
		return d, nil
	}
	base, err := os.UserConfigDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(base, "Dropbrief"), nil
}

// DefaultRoot is D:\Prompts when a D: drive exists, otherwise Documents\Dropbrief.
func DefaultRoot() string {
	if st, err := os.Stat(`D:\`); err == nil && st.IsDir() {
		return `D:\Prompts`
	}
	home, _ := os.UserHomeDir()
	return filepath.Join(home, "Documents", "Dropbrief")
}

func Defaults(lang string) Settings {
	if lang != "pl" {
		lang = "en"
	}
	s := Settings{RootDir: DefaultRoot(), Language: lang, Theme: "dark", IncludeHeader: true, EditorWidth: "narrow", SidebarWidth: 280}
	s.CopyTemplate = CopyTemplateFor(lang)
	return s
}

func CopyTemplateFor(lang string) string {
	if lang == "pl" {
		return CopyTemplatePL
	}
	return CopyTemplateEN
}

func path() (string, error) {
	d, err := Dir()
	if err != nil {
		return "", err
	}
	return filepath.Join(d, "settings.json"), nil
}

// Load returns saved settings merged over defaults; systemLang picks the default language.
func Load(systemLang string) Settings {
	s := Defaults(systemLang)
	p, err := path()
	if err != nil {
		return s
	}
	b, err := os.ReadFile(p)
	if err != nil {
		return s
	}
	_ = json.Unmarshal(b, &s)
	return Normalize(s, systemLang)
}

func Normalize(s Settings, systemLang string) Settings {
	d := Defaults(systemLang)
	if strings.TrimSpace(s.RootDir) == "" {
		s.RootDir = d.RootDir
	}
	if s.Language != "pl" && s.Language != "en" {
		s.Language = d.Language
	}
	if s.Theme != "dark" && s.Theme != "light" && s.Theme != "system" {
		s.Theme = "dark"
	}
	if s.EditorWidth != "narrow" && s.EditorWidth != "wide" {
		s.EditorWidth = "narrow"
	}
	if !strings.Contains(s.CopyTemplate, "{path}") {
		s.CopyTemplate = CopyTemplateFor(s.Language)
	}
	if s.SidebarWidth < 180 || s.SidebarWidth > 600 {
		s.SidebarWidth = 280
	}
	if s.OpenTabs == nil {
		s.OpenTabs = []string{}
	}
	return s
}

func Save(s Settings) error {
	p, err := path()
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
		return err
	}
	b, err := json.MarshalIndent(s, "", "  ")
	if err != nil {
		return err
	}
	tmp := p + ".tmp"
	if err := os.WriteFile(tmp, b, 0o644); err != nil {
		return err
	}
	return os.Rename(tmp, p)
}
