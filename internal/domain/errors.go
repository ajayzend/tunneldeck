package domain

import "fmt"

// Error is a typed, wrapped error carrying a FailureClass so callers can
// branch with errors.As instead of matching on message text.
type Error struct {
	Class FailureClass
	Op    string
	Err   error
}

func (e *Error) Error() string {
	if e.Err == nil {
		return fmt.Sprintf("%s: %s", e.Op, e.Class)
	}
	return fmt.Sprintf("%s: %s: %v", e.Op, e.Class, e.Err)
}

func (e *Error) Unwrap() error { return e.Err }

func NewError(class FailureClass, op string, err error) *Error {
	return &Error{Class: class, Op: op, Err: err}
}
