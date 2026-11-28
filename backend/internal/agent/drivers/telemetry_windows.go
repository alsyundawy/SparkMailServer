//go:build windows

package drivers

func readRootfsStatFS() (uint64, uint64, bool) {
	return 0, 0, false
}
