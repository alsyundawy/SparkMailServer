//go:build unix

package drivers

import (
	"os"

	"golang.org/x/sys/unix"
)

func acquireFlock(f *os.File) error {
	return unix.Flock(int(f.Fd()), unix.LOCK_EX)
}

func releaseFlock(f *os.File) error {
	return unix.Flock(int(f.Fd()), unix.LOCK_UN)
}
