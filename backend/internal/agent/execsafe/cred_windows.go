//go:build windows

package execsafe

import (
	"fmt"
	"os/exec"
)

func applyProcessCredential(_ *exec.Cmd, _, _ uint32) error {
	return fmt.Errorf("security violation: non-root UID/GID credential dropping requires Unix runtime")
}
