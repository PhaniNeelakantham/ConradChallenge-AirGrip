import { useEffect, useState } from "react";
import { ImComposer, ImThread } from "../components/ImThread";

// A therapist's conversation with one resident. api: remoteMessaging(...) or
// sampleMessaging. The care team's messages sit on the right; a colleague's
// carry their name so it's clear who said what.
export default function StaffThread({ api, patient, onChange }) {
  const [messages, setMessages] = useState(null);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    const load = () =>
      api.loadThread(patient.id).then(
        (list) => {
          if (!alive) return;
          setMessages(list);
          if (list.some((m) => !m.fromStaff && !m.readAt)) api.markThreadRead(patient.id).then(onChange, () => {});
        },
        (e) => alive && setError(e.message)
      );
    load();
    const stop = api.watch((m) => m.patientId === patient.id && load());
    return () => {
      alive = false;
      stop();
    };
  }, [api, patient.id, onChange]);

  const send = async () => {
    setSending(true);
    setError("");
    try {
      const m = await api.sendMessage(patient.id, draft);
      if (m) setMessages((list) => (list?.some((x) => x.id === m.id) ? list : [...(list ?? []), m]));
      setDraft("");
      onChange?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  };

  const firstName = patient.name.split(" ")[0];

  return (
    <div className="im">
      <ImThread
        messages={error && !messages ? [] : messages}
        isMine={(m) => m.fromStaff}
        nameOf={(m) => (m.fromStaff && m.senderId && m.senderId !== api.myId ? m.senderName : null)}
        empty={`No messages with ${patient.name} yet. They'll see yours on their device.`}
      />
      {error && (
        <p className="pin-error im-error" role="alert">
          {error}
        </p>
      )}
      <ImComposer
        card
        id={`reply-${patient.id}`}
        label={`Message to ${patient.name}`}
        value={draft}
        onChange={setDraft}
        onSend={send}
        sending={sending}
        placeholder={`Write to ${firstName}…`}
      />
    </div>
  );
}
