package main

import (
	"embed"
	"net/http"
	"net/url"
	"strings"

	"github.com/wailsapp/wails/v2"
	"github.com/wailsapp/wails/v2/pkg/options"
	"github.com/wailsapp/wails/v2/pkg/options/assetserver"
	"github.com/wailsapp/wails/v2/pkg/options/windows"
)

//go:embed all:frontend/dist
var assets embed.FS

// fileMiddleware serves prompt assets at /dbfile/<project>/<id>/assets/<name>.
func fileMiddleware(app *App) assetserver.Middleware {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if !strings.HasPrefix(r.URL.Path, "/dbfile/") {
				next.ServeHTTP(w, r)
				return
			}
			parts := strings.SplitN(strings.TrimPrefix(r.URL.EscapedPath(), "/dbfile/"), "/", 3)
			if len(parts) != 3 {
				http.NotFound(w, r)
				return
			}
			project, err1 := url.PathUnescape(parts[0])
			id, err2 := url.PathUnescape(parts[1])
			rel, err3 := url.PathUnescape(parts[2])
			if err1 != nil || err2 != nil || err3 != nil {
				http.NotFound(w, r)
				return
			}
			abs, err := app.currentStore().ResolveAsset(project, id, rel)
			if err != nil {
				http.NotFound(w, r)
				return
			}
			w.Header().Set("Cache-Control", "no-cache")
			http.ServeFile(w, r, abs)
		})
	}
}

func main() {
	app := NewApp()

	err := wails.Run(&options.App{
		Title:     "Dropbrief",
		Width:     1360,
		Height:    860,
		MinWidth:  820,
		MinHeight: 520,
		Frameless: true,
		AssetServer: &assetserver.Options{
			Assets:     assets,
			Middleware: fileMiddleware(app),
		},
		BackgroundColour: &options.RGBA{R: 30, G: 31, B: 34, A: 255},
		OnStartup:        app.startup,
		Windows: &windows.Options{
			WebviewIsTransparent: false,
			WindowIsTranslucent:  false,
			DisableWindowIcon:    false,
			Theme:                windows.SystemDefault,
		},
		Bind: []interface{}{app},
	})
	if err != nil {
		println("Error:", err.Error())
	}
}
