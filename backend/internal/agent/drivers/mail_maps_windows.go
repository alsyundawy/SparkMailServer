//go:build windows

package drivers

import "os"

func acquireFlock(_ *os.File) error {
	return nil
}

func releaseFlock(_ *os.File) error {
	return nil
}
