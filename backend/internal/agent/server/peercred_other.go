//go:build !linux && !darwin

package server

import (
	"fmt"
	"net"
	"runtime"
)

func extractPeerCredentials(_ *net.UnixConn) (int, int, error) {
	return -1, -1, fmt.Errorf("unix socket SO_PEERCRED unsupported on %s", runtime.GOOS)
}
