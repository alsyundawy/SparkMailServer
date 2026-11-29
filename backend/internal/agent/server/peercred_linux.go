//go:build linux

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
	var cred *unix.Ucred
	var sockErr error
	if cErr := raw.Control(func(fd uintptr) {
		cred, sockErr = unix.GetsockoptUcred(int(fd), unix.SOL_SOCKET, unix.SO_PEERCRED)
	}); cErr != nil {
		return -1, -1, cErr
	}
	if sockErr != nil {
		return -1, -1, sockErr
	}
	if cred == nil {
		return -1, -1, errors.New("nil peer ucred returned by kernel")
	}
	return int(cred.Uid), int(cred.Pid), nil
}
