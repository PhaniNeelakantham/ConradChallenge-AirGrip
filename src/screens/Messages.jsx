import { useEffect, useState } from "react";
import { CloudOff, MessageCircle } from "lucide-react";
import { ImComposer, ImThread } from "../components/ImThread";
import { deviceClient } from "../backend/client";
import { useSync } from "../backend/sync";
import { loadThread, markThreadRead, notifyTherapists, sendMessage, watchMessages } from "../backend/messages";
import { refreshInbox } from "../backend/residentInbox";
import { useProfiles } from "../data/profiles";

// One tap for the things residents most often want to say
const QUICK_REPLIES = ["I did my exercises today", "My hand hurts today", "Can you call me?", "Thank you!"];

// The resident's chat with their facility's therapists
export default function Messages() {
  const { active } = useProfiles();
  const { device } = useSync();
  const patientId = active?.patientId ?? null;
  const [messages, setMessages] = useState(null);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!patientId || !device) return undefined;
    let alive = true;
    const load = () =>
      loadThread(deviceClient, patientId).then(
        (list) => {
          if (!alive) return;
          setMessages(list);
          setError("");
          if (list.some((m) => m.fromStaff && !m.readAt)) markThreadRead(deviceClient, patientId).then(refreshInbox, () => {});
        },
        (e) => alive && setError(e.message)
      );
    load();
    const stop = watchMessages(deviceClient, device.orgId, (m) => m.patientId === patientId && load());
    return () => {
      alive = false;
      stop();
    };
  }, [patientId, device]);

  const send = async (text = draft) => {
    if (!text.trim() || sending) return;
    setSending(true);
    setError("");
    try {
      const m = await sendMessage(deviceClient, device.orgId, patientId, text);
      notifyTherapists(deviceClient, m.id);
      setMessages((list) => (list?.some((x) => x.id === m.id) ? list : [...(list ?? []), m]));
      setDraft("");
    } catch (e) {
      setError(e.message);
    } finally {
      setSending(false);
    }
  };

  if (!patientId) {
    return (
      <div className="msg-empty">
        <MessageCircle size={36} aria-hidden="true" />
        <p>Messages will be ready in a moment, once this device has synced.</p>
      </div>
    );
  }

  return (
    <section className="msg" aria-label="Messages">
      <header className="msg-head">
        <h1 className="title">Messages</h1>
        <p className="msg-sub">With your therapists at {device?.orgName ?? "your facility"}</p>
      </header>

      <div className="im msg-im">
        <ImThread
          large
          messages={error && !messages ? [] : messages}
          isMine={(m) => !m.fromStaff}
          nameOf={(m) => (m.fromStaff ? m.senderName || "Your therapist" : null)}
          empty="No messages yet. Say hello, or tap one of the buttons below."
        />
      </div>

      {error && (
        <p className="msg-error" role="alert">
          <CloudOff size={18} aria-hidden="true" /> {error}
        </p>
      )}

      <div className="msg-quick" role="group" aria-label="Quick messages">
        {QUICK_REPLIES.map((q) => (
          <button key={q} className="chip-btn" disabled={sending} onClick={() => send(q)}>
            {q}
          </button>
        ))}
      </div>

      <ImComposer
        large
        id="msg-input"
        label="Write a message"
        value={draft}
        onChange={setDraft}
        onSend={() => send()}
        sending={sending}
        placeholder="Message"
      />
    </section>
  );
}
