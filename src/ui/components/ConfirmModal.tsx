import React, { useEffect, useRef } from "react";
import { Button, Modal } from "react-bootstrap";

/** A small window on top of a modal: a question, Cancel and the action. Escape closes only this window, Enter is the action
 *  wherever the focus is, but on Cancel. */
export const ConfirmModal: React.FC<{ text: string; label: string; onConfirm: () => void; onCancel: () => void }> = ({ text, label, onConfirm, onCancel }) => {
  const run = useRef(onConfirm);
  run.current = onConfirm;
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.key !== "Enter") return;
      const own = e.target instanceof Element && e.target.closest(".gm-confirm-modal button");
      // repeat: still held down from the button that opened this
      if (own && !e.repeat) return;
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat) run.current();
    };
    window.addEventListener("keydown", h, true);
    return () => window.removeEventListener("keydown", h, true);
  }, []);
  return (
    <Modal show onHide={onCancel} centered className="gm-modal gm-confirm-modal" backdropClassName="gm-confirm-backdrop">
      <Modal.Body>{text}</Modal.Body>
      <Modal.Footer>
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
        <Button variant="danger" onClick={onConfirm} autoFocus>
          {label}
        </Button>
      </Modal.Footer>
    </Modal>
  );
};
