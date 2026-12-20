//go:build windows

package main

import (
	"os/exec"
	"strings"
	"syscall"

	"golang.org/x/sys/windows"
)

func systemLanguage() string {
	langs, err := windows.GetUserPreferredUILanguages(windows.MUI_LANGUAGE_NAME)
	if err == nil && len(langs) > 0 && strings.HasPrefix(strings.ToLower(langs[0]), "pl") {
		return "pl"
	}
	return "en"
}

// claudeArg makes the instruction safe inside one quoted cmd.exe / wt.exe argument.
func claudeArg(text string) string {
	r := strings.NewReplacer(`"`, `'`, "%", " procent", "\r", " ", "\n", " ")
	return r.Replace(text)
}

// launchClaude opens Windows Terminal (or cmd.exe) in repo and runs claude with text.
func launchClaude(repo, text string) error {
	arg := claudeArg(text)
	if wt, err := exec.LookPath("wt.exe"); err == nil {
		cmd := exec.Command(wt)
		// wt.exe splits commands on ';' unless escaped.
		wtArg := strings.ReplaceAll(arg, ";", `\;`)
		cmd.SysProcAttr = &syscall.SysProcAttr{CmdLine: `wt.exe -d "` + repo + `" cmd.exe /k claude "` + wtArg + `"`}
		return cmd.Start()
	}
	cmd := exec.Command("cmd.exe")
	cmd.SysProcAttr = &syscall.SysProcAttr{CmdLine: `cmd.exe /c start "Claude Code" /d "` + repo + `" cmd.exe /k claude "` + arg + `"`}
	return cmd.Start()
}
