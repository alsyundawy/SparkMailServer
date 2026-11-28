//go:build unix

package execsafe

import (
	"os/exec"
	"syscall"
)

func applyProcessCredential(cmd *exec.Cmd, uid, gid uint32) error {
	cmd.SysProcAttr = &syscall.SysProcAttr{
		Credential: &syscall.Credential{Uid: uid, Gid: gid},
	}
	return nil
}
