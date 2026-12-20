// Package store keeps Dropbrief prompts on disk.
//
// Layout of the library:
//
//	<root>/<project>/.dropbrief-project.json   project settings (linked repository)
//	<root>/<project>/<prompt-id>/prompt.md     the prompt Claude Code reads
//	<root>/<project>/<prompt-id>/.dropbrief.json  editor document and metadata
//	<root>/<project>/<prompt-id>/assets/       screenshots and attached files
//	<root>/<project>/<prompt-id>/.history/     older versions of prompt.md
//	<root>/.trash/                             deleted prompts
package store

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"
	"unicode"
)

const (
	PromptFile     = "prompt.md"
	MetaFile       = ".dropbrief.json"
	ProjectFile    = ".dropbrief-project.json"
	AssetsDir      = "assets"
	HistoryDir     = ".history"
	TrashDir       = ".trash"
	historyEvery   = 5 * time.Minute
	historyMaxKeep = 30
)

var ErrInvalidName = errors.New("invalid name")

// Status of a prompt.
const (
	StatusDraft = "draft"
	StatusSent  = "sent"
	StatusDone  = "done"
)

type Project struct {
	Name     string `json:"name"`
	Path     string `json:"path"`
	RepoPath string `json:"repoPath"`
	Prompts  int    `json:"prompts"`
}

type PromptMeta struct {
	Project string `json:"project"`
	ID      string `json:"id"`
	Title   string `json:"title"`
	Status  string `json:"status"`
	Created string `json:"created"`
	Updated string `json:"updated"`
	Dir     string `json:"dir"`
	File    string `json:"file"`
}

type PromptData struct {
	Meta     PromptMeta `json:"meta"`
	Doc      string     `json:"doc"`
	Markdown string     `json:"markdown"`
}

type Asset struct {
	Rel     string `json:"rel"`
	Name    string `json:"name"`
	Abs     string `json:"abs"`
	IsImage bool   `json:"isImage"`
	Size    int64  `json:"size"`
}

type SearchHit struct {
	Project string `json:"project"`
	ID      string `json:"id"`
	Title   string `json:"title"`
	Snippet string `json:"snippet"`
}

type metaFile struct {
	Version int             `json:"version"`
	Title   string          `json:"title"`
	Status  string          `json:"status"`
	Created string          `json:"created"`
	Updated string          `json:"updated"`
	Doc     json.RawMessage `json:"doc,omitempty"`
}

type projectFile struct {
	RepoPath string `json:"repoPath"`
}

type Store struct {
	Root string
	now  func() time.Time
}

func New(root string) *Store {
	return &Store{Root: root, now: time.Now}
}

// checkName accepts a single path segment without traversal or reserved characters.
func checkName(name string) error {
	if name == "" || name == "." || name == ".." || strings.HasPrefix(name, ".") {
		return ErrInvalidName
	}
	if strings.ContainsAny(name, `/\:*?"<>|`) || strings.ContainsRune(name, 0) {
		return ErrInvalidName
	}
	if strings.TrimSpace(name) != name || strings.HasSuffix(name, ".") {
		return ErrInvalidName
	}
	return nil
}

func (s *Store) projectDir(project string) (string, error) {
	if err := checkName(project); err != nil {
		return "", fmt.Errorf("project %q: %w", project, err)
	}
	return filepath.Join(s.Root, project), nil
}

func (s *Store) promptDir(project, id string) (string, error) {
	pd, err := s.projectDir(project)
	if err != nil {
		return "", err
	}
	if err := checkName(id); err != nil {
		return "", fmt.Errorf("prompt %q: %w", id, err)
	}
	return filepath.Join(pd, id), nil
}

var polish = map[rune]string{
	'ą': "a", 'ć': "c", 'ę': "e", 'ł': "l", 'ń': "n", 'ó': "o", 'ś': "s", 'ź': "z", 'ż': "z",
	'ä': "a", 'ö': "o", 'ü': "u", 'ß': "ss", 'é': "e", 'è': "e", 'á': "a", 'í': "i", 'ú': "u", 'č': "c", 'š': "s", 'ž': "z", 'ř': "r", 'ý': "y", 'ě': "e",
}

// Slug turns a title into a short file-system friendly name.
func Slug(title string, max int) string {
	var b strings.Builder
	dash := false
	for _, r := range strings.ToLower(title) {
		if t, ok := polish[r]; ok {
			b.WriteString(t)
			dash = false
			continue
		}
		if r < 128 && (unicode.IsLetter(r) || unicode.IsDigit(r)) {
			b.WriteRune(r)
			dash = false
			continue
		}
		if !dash && b.Len() > 0 {
			b.WriteByte('-')
			dash = true
		}
	}
	out := strings.Trim(b.String(), "-")
	if len(out) > max {
		out = strings.Trim(out[:max], "-")
	}
	return out
}

// CleanProjectName keeps a readable project name that is safe as a folder.
func CleanProjectName(name string) string {
	name = strings.TrimSpace(name)
	var b strings.Builder
	for _, r := range name {
		if strings.ContainsRune(`/\:*?"<>|`, r) || r < 32 {
			b.WriteRune('-')
			continue
		}
		b.WriteRune(r)
	}
	out := strings.Trim(strings.TrimSpace(b.String()), ".")
	if len([]rune(out)) > 60 {
		out = string([]rune(out)[:60])
	}
	return strings.TrimSpace(out)
}

func (s *Store) EnsureRoot() error {
	return os.MkdirAll(s.Root, 0o755)
}

func (s *Store) ListProjects() ([]Project, error) {
	if err := s.EnsureRoot(); err != nil {
		return nil, err
	}
	entries, err := os.ReadDir(s.Root)
	if err != nil {
		return nil, err
	}
	out := []Project{}
	for _, e := range entries {
		if !e.IsDir() || checkName(e.Name()) != nil {
			continue
		}
		p, err := s.GetProject(e.Name())
		if err != nil {
			continue
		}
		out = append(out, p)
	}
	sort.Slice(out, func(i, j int) bool { return strings.ToLower(out[i].Name) < strings.ToLower(out[j].Name) })
	return out, nil
}

func (s *Store) GetProject(name string) (Project, error) {
	dir, err := s.projectDir(name)
	if err != nil {
		return Project{}, err
	}
	if _, err := os.Stat(dir); err != nil {
		return Project{}, err
	}
	p := Project{Name: name, Path: dir}
	var pf projectFile
	if b, err := os.ReadFile(filepath.Join(dir, ProjectFile)); err == nil {
		_ = json.Unmarshal(b, &pf)
		p.RepoPath = pf.RepoPath
	}
	if entries, err := os.ReadDir(dir); err == nil {
		for _, e := range entries {
			if e.IsDir() && fileExists(filepath.Join(dir, e.Name(), MetaFile)) {
				p.Prompts++
			}
		}
	}
	return p, nil
}

func (s *Store) CreateProject(name string) (Project, error) {
	name = CleanProjectName(name)
	dir, err := s.projectDir(name)
	if err != nil {
		return Project{}, err
	}
	if fileExists(dir) {
		return Project{}, fmt.Errorf("project %q already exists", name)
	}
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return Project{}, err
	}
	return s.GetProject(name)
}

func (s *Store) SetProjectRepo(name, repoPath string) error {
	dir, err := s.projectDir(name)
	if err != nil {
		return err
	}
	b, _ := json.MarshalIndent(projectFile{RepoPath: repoPath}, "", "  ")
	return writeAtomic(filepath.Join(dir, ProjectFile), b)
}

func (s *Store) RenameProject(oldName, newName string) (Project, error) {
	newName = CleanProjectName(newName)
	from, err := s.projectDir(oldName)
	if err != nil {
		return Project{}, err
	}
	to, err := s.projectDir(newName)
	if err != nil {
		return Project{}, err
	}
	if fileExists(to) && !strings.EqualFold(from, to) {
		return Project{}, fmt.Errorf("project %q already exists", newName)
	}
	if err := os.Rename(from, to); err != nil {
		return Project{}, err
	}
	return s.GetProject(newName)
}

func (s *Store) ListPrompts(project string) ([]PromptMeta, error) {
	dir, err := s.projectDir(project)
	if err != nil {
		return nil, err
	}
	entries, err := os.ReadDir(dir)
	if err != nil {
		return nil, err
	}
	out := []PromptMeta{}
	for _, e := range entries {
		if !e.IsDir() || checkName(e.Name()) != nil {
			continue
		}
		m, err := s.readMeta(project, e.Name())
		if err != nil {
			continue
		}
		out = append(out, m.toPromptMeta(project, e.Name(), filepath.Join(dir, e.Name())))
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Updated > out[j].Updated })
	return out, nil
}

func (m metaFile) toPromptMeta(project, id, dir string) PromptMeta {
	return PromptMeta{
		Project: project, ID: id, Title: m.Title, Status: m.Status,
		Created: m.Created, Updated: m.Updated, Dir: dir,
		File: filepath.Join(dir, PromptFile),
	}
}

func (s *Store) readMeta(project, id string) (metaFile, error) {
	dir, err := s.promptDir(project, id)
	if err != nil {
		return metaFile{}, err
	}
	b, err := os.ReadFile(filepath.Join(dir, MetaFile))
	if err != nil {
		return metaFile{}, err
	}
	var m metaFile
	if err := json.Unmarshal(b, &m); err != nil {
		return metaFile{}, err
	}
	if m.Status == "" {
		m.Status = StatusDraft
	}
	return m, nil
}

// CreatePrompt makes a new prompt folder named <date>-<slug>.
func (s *Store) CreatePrompt(project, title, doc, markdown string) (PromptMeta, error) {
	pd, err := s.projectDir(project)
	if err != nil {
		return PromptMeta{}, err
	}
	if !fileExists(pd) {
		return PromptMeta{}, fmt.Errorf("project %q does not exist", project)
	}
	now := s.now()
	slug := Slug(title, 48)
	if slug == "" {
		slug = "prompt"
	}
	base := now.Format("2006-01-02") + "-" + slug
	id := base
	for i := 2; fileExists(filepath.Join(pd, id)); i++ {
		id = fmt.Sprintf("%s-%d", base, i)
	}
	dir := filepath.Join(pd, id)
	if err := os.MkdirAll(filepath.Join(dir, AssetsDir), 0o755); err != nil {
		return PromptMeta{}, err
	}
	m := metaFile{Version: 1, Title: title, Status: StatusDraft, Created: now.Format(time.RFC3339), Updated: now.Format(time.RFC3339)}
	if doc != "" {
		m.Doc = json.RawMessage(doc)
	}
	if err := s.writeMeta(dir, m); err != nil {
		return PromptMeta{}, err
	}
	if err := writeAtomic(filepath.Join(dir, PromptFile), []byte(markdown)); err != nil {
		return PromptMeta{}, err
	}
	return m.toPromptMeta(project, id, dir), nil
}

func (s *Store) writeMeta(dir string, m metaFile) error {
	if len(m.Doc) > 0 && !json.Valid(m.Doc) {
		return errors.New("document is not valid JSON")
	}
	b, err := json.MarshalIndent(m, "", "  ")
	if err != nil {
		return err
	}
	return writeAtomic(filepath.Join(dir, MetaFile), b)
}

func (s *Store) LoadPrompt(project, id string) (PromptData, error) {
	dir, err := s.promptDir(project, id)
	if err != nil {
		return PromptData{}, err
	}
	m, err := s.readMeta(project, id)
	if err != nil {
		return PromptData{}, err
	}
	md, _ := os.ReadFile(filepath.Join(dir, PromptFile))
	return PromptData{Meta: m.toPromptMeta(project, id, dir), Doc: string(m.Doc), Markdown: string(md)}, nil
}

// SavePrompt stores the editor document and the generated markdown.
// An older prompt.md is kept in .history at most every few minutes.
func (s *Store) SavePrompt(project, id, title, status, doc, markdown string) (PromptMeta, error) {
	dir, err := s.promptDir(project, id)
	if err != nil {
		return PromptMeta{}, err
	}
	m, err := s.readMeta(project, id)
	if err != nil {
		return PromptMeta{}, err
	}
	if title != "" {
		m.Title = title
	}
	switch status {
	case StatusDraft, StatusSent, StatusDone:
		m.Status = status
	}
	if doc != "" {
		m.Doc = json.RawMessage(doc)
	}
	now := s.now()
	m.Updated = now.Format(time.RFC3339)
	mdPath := filepath.Join(dir, PromptFile)
	if old, err := os.ReadFile(mdPath); err == nil && len(old) > 0 && string(old) != markdown {
		s.snapshot(dir, old, now)
	}
	if err := s.writeMeta(dir, m); err != nil {
		return PromptMeta{}, err
	}
	if err := writeAtomic(mdPath, []byte(markdown)); err != nil {
		return PromptMeta{}, err
	}
	return m.toPromptMeta(project, id, dir), nil
}

func (s *Store) snapshot(dir string, content []byte, now time.Time) {
	hd := filepath.Join(dir, HistoryDir)
	entries, _ := os.ReadDir(hd)
	names := []string{}
	for _, e := range entries {
		if !e.IsDir() && strings.HasSuffix(e.Name(), ".md") {
			names = append(names, e.Name())
		}
	}
	sort.Strings(names)
	if len(names) > 0 {
		last := strings.TrimSuffix(names[len(names)-1], ".md")
		if t, err := time.ParseInLocation("20060102-150405", last, now.Location()); err == nil && now.Sub(t) < historyEvery {
			return
		}
	}
	if err := os.MkdirAll(hd, 0o755); err != nil {
		return
	}
	_ = os.WriteFile(filepath.Join(hd, now.Format("20060102-150405")+".md"), content, 0o644)
	names = append(names, now.Format("20060102-150405")+".md")
	for len(names) > historyMaxKeep {
		_ = os.Remove(filepath.Join(hd, names[0]))
		names = names[1:]
	}
}

// DeletePrompt moves the prompt folder to <root>/.trash.
func (s *Store) DeletePrompt(project, id string) error {
	dir, err := s.promptDir(project, id)
	if err != nil {
		return err
	}
	trash := filepath.Join(s.Root, TrashDir)
	if err := os.MkdirAll(trash, 0o755); err != nil {
		return err
	}
	target := filepath.Join(trash, project+"__"+id+"__"+s.now().Format("20060102-150405"))
	return os.Rename(dir, target)
}

var imageExt = map[string]bool{".png": true, ".jpg": true, ".jpeg": true, ".gif": true, ".webp": true, ".bmp": true, ".svg": true}

func IsImage(name string) bool { return imageExt[strings.ToLower(filepath.Ext(name))] }

// nextAssetName returns "NN-slug.ext" that does not exist yet in the assets folder.
func nextAssetName(assets, name string) string {
	ext := strings.ToLower(filepath.Ext(name))
	if len(ext) > 10 || strings.ContainsAny(ext, ` /\`) {
		ext = ""
	}
	stem := Slug(strings.TrimSuffix(filepath.Base(name), filepath.Ext(name)), 40)
	if stem == "" {
		stem = "plik"
	}
	n := 1
	if entries, err := os.ReadDir(assets); err == nil {
		n = len(entries) + 1
	}
	for {
		candidate := fmt.Sprintf("%02d-%s%s", n, stem, ext)
		if !fileExists(filepath.Join(assets, candidate)) {
			return candidate
		}
		n++
	}
}

// SaveAsset writes bytes (a pasted screenshot) into the prompt's assets folder.
func (s *Store) SaveAsset(project, id, name string, data []byte) (Asset, error) {
	dir, err := s.promptDir(project, id)
	if err != nil {
		return Asset{}, err
	}
	assets := filepath.Join(dir, AssetsDir)
	if err := os.MkdirAll(assets, 0o755); err != nil {
		return Asset{}, err
	}
	fn := nextAssetName(assets, name)
	abs := filepath.Join(assets, fn)
	if err := os.WriteFile(abs, data, 0o644); err != nil {
		return Asset{}, err
	}
	return Asset{Rel: AssetsDir + "/" + fn, Name: fn, Abs: abs, IsImage: IsImage(fn), Size: int64(len(data))}, nil
}

// ImportFile copies a file dropped from Explorer into the assets folder.
func (s *Store) ImportFile(project, id, src string) (Asset, error) {
	dir, err := s.promptDir(project, id)
	if err != nil {
		return Asset{}, err
	}
	st, err := os.Stat(src)
	if err != nil {
		return Asset{}, err
	}
	if st.IsDir() {
		return Asset{}, fmt.Errorf("%s is a folder", src)
	}
	assets := filepath.Join(dir, AssetsDir)
	if err := os.MkdirAll(assets, 0o755); err != nil {
		return Asset{}, err
	}
	fn := nextAssetName(assets, filepath.Base(src))
	abs := filepath.Join(assets, fn)
	in, err := os.Open(src)
	if err != nil {
		return Asset{}, err
	}
	defer in.Close()
	out, err := os.Create(abs)
	if err != nil {
		return Asset{}, err
	}
	n, err := io.Copy(out, in)
	if cerr := out.Close(); err == nil {
		err = cerr
	}
	if err != nil {
		_ = os.Remove(abs)
		return Asset{}, err
	}
	return Asset{Rel: AssetsDir + "/" + fn, Name: fn, Abs: abs, IsImage: IsImage(fn), Size: n}, nil
}

// ResolveAsset maps project/id/rel to an absolute path inside the prompt folder.
func (s *Store) ResolveAsset(project, id, rel string) (string, error) {
	dir, err := s.promptDir(project, id)
	if err != nil {
		return "", err
	}
	clean := filepath.Clean(filepath.FromSlash(rel))
	if filepath.IsAbs(clean) || strings.HasPrefix(clean, "..") || filepath.VolumeName(clean) != "" {
		return "", ErrInvalidName
	}
	abs := filepath.Join(dir, clean)
	if !strings.HasPrefix(abs, filepath.Join(dir, AssetsDir)+string(filepath.Separator)) {
		return "", ErrInvalidName
	}
	return abs, nil
}

// Search looks for the query in titles and prompt.md of every prompt.
func (s *Store) Search(query string, limit int) ([]SearchHit, error) {
	q := strings.ToLower(strings.TrimSpace(query))
	hits := []SearchHit{}
	if q == "" {
		return hits, nil
	}
	projects, err := s.ListProjects()
	if err != nil {
		return nil, err
	}
	for _, p := range projects {
		prompts, err := s.ListPrompts(p.Name)
		if err != nil {
			continue
		}
		for _, pm := range prompts {
			md, _ := os.ReadFile(pm.File)
			text := string(md)
			lower := strings.ToLower(text)
			idx := strings.Index(lower, q)
			if idx < 0 && !strings.Contains(strings.ToLower(pm.Title), q) {
				continue
			}
			hits = append(hits, SearchHit{Project: p.Name, ID: pm.ID, Title: pm.Title, Snippet: snippet(text, idx, len(q))})
			if limit > 0 && len(hits) >= limit {
				return hits, nil
			}
		}
	}
	return hits, nil
}

func snippet(text string, idx, n int) string {
	if idx < 0 {
		return ""
	}
	start := idx - 40
	if start < 0 {
		start = 0
	}
	end := idx + n + 60
	if end > len(text) {
		end = len(text)
	}
	// keep valid UTF-8 boundaries
	for start > 0 && !utf8Start(text[start]) {
		start--
	}
	for end < len(text) && !utf8Start(text[end]) {
		end++
	}
	s := strings.Join(strings.Fields(text[start:end]), " ")
	if start > 0 {
		s = "…" + s
	}
	if end < len(text) {
		s += "…"
	}
	return s
}

func utf8Start(b byte) bool { return b&0xC0 != 0x80 }

func fileExists(p string) bool {
	_, err := os.Stat(p)
	return err == nil
}

func writeAtomic(path string, data []byte) error {
	tmp := path + ".tmp"
	if err := os.WriteFile(tmp, data, 0o644); err != nil {
		return err
	}
	return os.Rename(tmp, path)
}
