package fileops

import (
	"fmt"
	"io"
)

func copyBoundedEntry(dst io.Writer, src io.Reader, maxBytes int64) (int64, error) {
	n, err := io.Copy(dst, io.LimitReader(src, maxBytes+1))
	if err != nil {
		return n, err
	}
	if n > maxBytes {
		return n, fmt.Errorf("entry exceeds max allowed byte size %d", maxBytes)
	}
	return n, nil
}
