//go:build !windows

package main

import (
	"errors"
	"os"
	"strings"
)

func systemLanguage() string {
	if strings.HasPrefix(strings.ToLower(os.Getenv("LANG")), "pl") {
		return "pl"
	}
	return "en"
}

func launchClaude(repo, text string) error {
	return errors.New("launching Claude Code is only supported on Windows for now")
}
