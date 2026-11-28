//go:build unix

package drivers

import "golang.org/x/sys/unix"

func readRootfsStatFS() (uint64, uint64, bool) {
	var st unix.Statfs_t
	if err := unix.Statfs("/", &st); err != nil || st.Bsize <= 0 {
		return 0, 0, false
	}
	bsize := uint64(st.Bsize)
	return st.Blocks * bsize, st.Bavail * bsize, true
}
