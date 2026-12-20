package main

import (
	"context"
	"encoding/base64"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"strings"
	"sync"
	"time"

	"github.com/mateuszsury/dropbrief/internal/linkmeta"
	"github.com/mateuszsury/dropbrief/internal/settings"
	"github.com/mateuszsury/dropbrief/internal/store"
	"github.com/wailsapp/wails/v2/pkg/runtime"
)

// Version is set at build time with -ldflags "-X main.Version=..."
var Version = "0.1.0-dev"

// App is bound to the frontend; every exported method is callable from TypeScript.
type App struct {
	ctx        context.Context
	mu         sync.Mutex
	settings   settings.Settings
	store      *store.Store
	sysLang    string
	httpClient *http.Client
}

func NewApp() *App {
	lang := systemLanguage()
	s := settings.Load(lang)
	return &App{settings: s, store: store.New(s.RootDir), sysLang: lang, httpClient: &http.Client{Timeout: 8 * time.Second}}
}

func (a *App) startup(ctx context.Context) {
	a.ctx = ctx
	_ = a.store.EnsureRoot()
}

func (a *App) currentStore() *store.Store {
	a.mu.Lock()
	defer a.mu.Unlock()
	return a.store
}

// AppInfo describes the running build.
type AppInfo struct {
	Version    string `json:"version"`
	SystemLang string `json:"systemLang"`
	SettingsAt string `json:"settingsAt"`
}

func (a *App) GetAppInfo() AppInfo {
	d, _ := settings.Dir()
	return AppInfo{Version: Version, SystemLang: a.sysLang, SettingsAt: d}
}

func (a *App) GetSettings() settings.Settings {
	a.mu.Lock()
	defer a.mu.Unlock()
	return a.settings
}

func (a *App) SaveSettings(s settings.Settings) (settings.Settings, error) {
	s = settings.Normalize(s, a.sysLang)
	if err := os.MkdirAll(s.RootDir, 0o755); err != nil {
		return a.GetSettings(), fmt.Errorf("cannot use folder %s: %w", s.RootDir, err)
	}
	if err := settings.Save(s); err != nil {
		return a.GetSettings(), err
	}
	a.mu.Lock()
	a.settings = s
	if a.store.Root != s.RootDir {
		a.store = store.New(s.RootDir)
	}
	a.mu.Unlock()
	return s, nil
}

func (a *App) ListProjects() ([]store.Project, error) { return a.currentStore().ListProjects() }

func (a *App) CreateProject(name string) (store.Project, error) {
	return a.currentStore().CreateProject(name)
}

func (a *App) RenameProject(oldName, newName string) (store.Project, error) {
	return a.currentStore().RenameProject(oldName, newName)
}

func (a *App) SetProjectRepo(name, repoPath string) error {
	return a.currentStore().SetProjectRepo(name, repoPath)
}

func (a *App) ListPrompts(project string) ([]store.PromptMeta, error) {
	return a.currentStore().ListPrompts(project)
}

func (a *App) CreatePrompt(project, title, doc, markdown string) (store.PromptMeta, error) {
	return a.currentStore().CreatePrompt(project, title, doc, markdown)
}

func (a *App) LoadPrompt(project, id string) (store.PromptData, error) {
	return a.currentStore().LoadPrompt(project, id)
}

func (a *App) SavePrompt(project, id, title, status, doc, markdown string) (store.PromptMeta, error) {
	return a.currentStore().SavePrompt(project, id, title, status, doc, markdown)
}

func (a *App) DeletePrompt(project, id string) error {
	return a.currentStore().DeletePrompt(project, id)
}

// SaveAssetBase64 stores a pasted image (base64 without the data: prefix).
func (a *App) SaveAssetBase64(project, id, name, b64 string) (store.Asset, error) {
	if i := strings.Index(b64, ","); strings.HasPrefix(b64, "data:") && i > 0 {
		b64 = b64[i+1:]
	}
	data, err := base64.StdEncoding.DecodeString(b64)
	if err != nil {
		return store.Asset{}, err
	}
	if len(data) > 50*1024*1024 {
		return store.Asset{}, errors.New("file is larger than 50 MB")
	}
	return a.currentStore().SaveAsset(project, id, name, data)
}

// ImportFiles copies files dropped from Explorer into the prompt's assets.
func (a *App) ImportFiles(project, id string, paths []string) ([]store.Asset, error) {
	out := []store.Asset{}
	var errs []string
	for _, p := range paths {
		asset, err := a.currentStore().ImportFile(project, id, p)
		if err != nil {
			errs = append(errs, err.Error())
			continue
		}
		out = append(out, asset)
	}
	if len(errs) > 0 && len(out) == 0 {
		return out, errors.New(strings.Join(errs, "; "))
	}
	return out, nil
}

// ReadTextFile returns a small text file's content, for dropping logs and code as blocks.
func (a *App) ReadTextFile(path string) (string, error) {
	st, err := os.Stat(path)
	if err != nil {
		return "", err
	}
	if st.Size() > 256*1024 {
		return "", errors.New("file is too large to insert as text")
	}
	b, err := os.ReadFile(path)
	if err != nil {
		return "", err
	}
	return string(b), nil
}

func (a *App) FetchLinkTitle(rawURL string) string {
	t, err := linkmeta.Title(a.ctx, a.httpClient, rawURL)
	if err != nil {
		return ""
	}
	return t
}

func (a *App) Search(query string) ([]store.SearchHit, error) {
	return a.currentStore().Search(query, 50)
}

func (a *App) CopyText(text string) error {
	return runtime.ClipboardSetText(a.ctx, text)
}

// CopyForClaude copies the instruction with the prompt's path and marks the prompt as sent.
func (a *App) CopyForClaude(project, id string) (string, error) {
	d, err := a.currentStore().LoadPrompt(project, id)
	if err != nil {
		return "", err
	}
	text := strings.ReplaceAll(a.GetSettings().CopyTemplate, "{path}", d.Meta.File)
	if err := runtime.ClipboardSetText(a.ctx, text); err != nil {
		return "", err
	}
	if d.Meta.Status == store.StatusDraft {
		_, _ = a.currentStore().SavePrompt(project, id, "", store.StatusSent, "", d.Markdown)
	}
	return text, nil
}

func (a *App) RevealInExplorer(path string) error {
	if _, err := os.Stat(path); err != nil {
		return err
	}
	return exec.Command("explorer.exe", "/select,", path).Start()
}

func (a *App) OpenPath(path string) error {
	if _, err := os.Stat(path); err != nil {
		return err
	}
	return exec.Command("explorer.exe", path).Start()
}

func (a *App) OpenURL(rawURL string) {
	if u, err := url.Parse(rawURL); err == nil && (u.Scheme == "http" || u.Scheme == "https") {
		runtime.BrowserOpenURL(a.ctx, rawURL)
	}
}

func (a *App) PickFolder(title string) (string, error) {
	return runtime.OpenDirectoryDialog(a.ctx, runtime.OpenDialogOptions{Title: title})
}

func (a *App) PickFiles(title string) ([]string, error) {
	return runtime.OpenMultipleFilesDialog(a.ctx, runtime.OpenDialogOptions{Title: title})
}

// OpenInClaude starts Claude Code in the project's repository with the prompt.
func (a *App) OpenInClaude(project, id string) error {
	p, err := a.currentStore().GetProject(project)
	if err != nil {
		return err
	}
	if p.RepoPath == "" {
		return errors.New("NO_REPO")
	}
	if st, err := os.Stat(p.RepoPath); err != nil || !st.IsDir() {
		return fmt.Errorf("repository folder %s does not exist", p.RepoPath)
	}
	d, err := a.currentStore().LoadPrompt(project, id)
	if err != nil {
		return err
	}
	text := strings.ReplaceAll(a.GetSettings().CopyTemplate, "{path}", d.Meta.File)
	if err := launchClaude(p.RepoPath, text); err != nil {
		return err
	}
	if d.Meta.Status == store.StatusDraft {
		_, _ = a.currentStore().SavePrompt(project, id, "", store.StatusSent, "", d.Markdown)
	}
	return nil
}
