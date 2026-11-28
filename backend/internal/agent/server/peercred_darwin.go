//go:build darwin

package server

import (
	"errors"
	"net"

	"golang.org/x/sys/unix"
)

func extractPeerCredentials(conn *net.UnixConn) (uid int, pid int, err error) {
	raw, err := conn.SyscallConn()
	if err != nil {
		return -1, -1, err
	}
	var cred *unix.Xucred
	var sockErr error
	if cErr := raw.Control(func(fd uintptr) {
		cred, sockErr = unix.GetsockoptXucred(int(fd), unix.SOL_LOCAL, unix.LOCAL_PEERCRED)
	}); cErr != nil {
		return -1, -1, cErr
	}
	if sockErr != nil {
		return -1, -1, sockErr
	}
	if cred == nil {
		return -1, -1, errors.New("nil peer xucred returned by kernel")
	}
	return int(cred.Uid), 0, nil
}
