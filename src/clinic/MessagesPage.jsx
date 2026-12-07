import { useState } from "react";
import { useSlidingIndicator } from "../hooks/useSlidingIndicator";
import { ArrowLeft, MoreHorizontal, RefreshCw, Search } from "lucide-react";
import Avatar from "../profiles/Avatar";
import { relativeDay } from "../data/caseload";
import StaffThread from "./StaffThread";

// "now", "3:41 PM", "Mon", "Sep 22", "Sep 10, 2025"
function shortTime(ms) {
  const d = new Date(ms);
  const diff = Date.now() - ms;
  if (diff < 60 * 1000) return "now";
  if (new Date().toDateString() === d.toDateString())
    return d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  if (diff < 6 * 24 * 3600 * 1000) return d.toLocaleDateString(undefined, { weekday: "short" });
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric", ...(sameYear ? {} : { year: "numeric" }) });
}

const TABS = [
  { id: "all", label: "All" },
  { id: "reply", label: "Needs reply" },
];

// The therapist's inbox: conversations on the left, one conversation on the right
// initialOpenId: open this conversation first (e.g. from a tapped notification)
export default function MessagesPage({
  api,
  summaries,
  threads,
  onChange,
  onViewProgress,
  refreshing,
  onRefresh,
  initialOpenId = null,
}) {
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState("all");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const { containerRef: tabListRef, indicatorRef: tabLineRef } = useSlidingIndicator();
  const [openId, setOpenId] = useState(
    () => initialOpenId ?? (window.matchMedia("(min-width: 900px)").matches ? "first" : null),
  );

  const byPatient = new Map(threads.map((t) => [t.patientId, t]));
  const needsReply = threads.filter((t) => !t.last.fromStaff).length;
  const rows = summaries
    .map((s) => ({ s, t: byPatient.get(s.profile.id) }))
    .filter(({ s }) => s.profile.name.toLowerCase().includes(query.trim().toLowerCase()))
    .filter(({ t }) => tab === "all" || (t && !t.last.fromStaff))
    .filter(({ t }) => !unreadOnly || t?.unread)
    .sort((a, b) => (b.t?.last.at ?? 0) - (a.t?.last.at ?? 0));

  // "first" means the most recent conversation overall, never one picked by a
  // filter, so filtering can't open (and mark read) a conversation by itself
  const newest = summaries
    .map((sm) => ({ sm, at: byPatient.get(sm.profile.id)?.last.at ?? 0 }))
    .sort((a, b) => b.at - a.at)[0]?.sm;
  const open = openId === "first" ? (newest ?? null) : (summaries.find((sm) => sm.profile.id === openId) ?? null);

  return (
    <div className={`mp${open ? " has-open" : ""}`}>
      <aside className="mp-list" aria-label="Conversations">
        <div className="mp-tools">
          <label className="mp-search">
            <Search size={17} aria-hidden="true" />
            <span className="sr-only">Search for name</span>
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search for name" />
          </label>
          <button className="mp-round" onClick={onRefresh} aria-label="Refresh" title="Refresh">
            <RefreshCw size={16} aria-hidden="true" className={refreshing ? "spin" : ""} />
          </button>
        </div>

        <div className="mp-tabs">
          <div className="mp-tablist" role="tablist" ref={tabListRef}>
            <span className="mp-tab-line" ref={tabLineRef} aria-hidden="true" />
            {TABS.map((t) => (
              <button
                key={t.id}
                role="tab"
                data-active={tab === t.id}
                aria-selected={tab === t.id}
                className="mp-tab"
                onClick={() => setTab(t.id)}
              >
                {t.label}
                {t.id === "reply" && needsReply > 0 && (
                  <span key={needsReply} className="mp-tab-count">
                    {needsReply}
                  </span>
                )}
              </button>
            ))}
          </div>
          <label className="mp-unread">
            <span>Unread</span>
            <button
              type="button"
              className="mp-toggle"
              role="switch"
              aria-label="Show unread only"
              aria-checked={unreadOnly}
              onClick={() => setUnreadOnly(!unreadOnly)}
            />
          </label>
        </div>

        <div className="mp-rows">
          {rows.map(({ s, t }, i) => (
            <button
              key={s.profile.id}
              className={`mp-row${open?.profile.id === s.profile.id ? " is-open" : ""}`}
              style={{ "--i": Math.min(i, 10) }}
              onClick={() => setOpenId(s.profile.id)}
            >
              <Avatar profile={s.profile} size={40} />
              <span className="mp-row-main">
                <span className="mp-row-top">
                  <span className="mp-row-name">{s.profile.name}</span>
                  {t && <span className="mp-row-date">{shortTime(t.last.at)}</span>}
                  {t?.unread ? (
                    <span key={t.unread} className="mp-row-count">
                      {t.unread}
                    </span>
                  ) : null}
                </span>
                <span className="mp-row-preview">
                  {t ? `${t.last.fromStaff ? "You" : s.profile.name.split(" ")[0]}: ${t.last.body}` : "No messages yet"}
                </span>
              </span>
            </button>
          ))}
          {rows.length === 0 && (
            <p className="mp-none">{unreadOnly || tab !== "all" ? "You're all caught up." : "No residents match."}</p>
          )}
        </div>
      </aside>

      <section className="mp-chat" aria-label={open ? `Conversation with ${open.profile.name}` : "Conversation"}>
        {open ? (
          <div key={open.profile.id} className="mp-chat-in">
            <header className="mp-head">
              <button className="mp-back" onClick={() => setOpenId(null)} aria-label="Back to conversations">
                <ArrowLeft size={20} aria-hidden="true" />
              </button>
              <Avatar profile={open.profile} size={40} />
              <div className="mp-head-who">
                <span className="mp-head-name">{open.profile.name}</span>
                <span className="mp-head-sub">
                  {open.profile.hand === "left" ? "Left" : "Right"} hand · last session{" "}
                  {relativeDay(open.lastAt).toLowerCase()}
                </span>
              </div>
              <button className="mp-pill" onClick={() => onViewProgress(open.profile.id)}>
                View progress
              </button>
              <button
                className="mp-round"
                onClick={() => onViewProgress(open.profile.id)}
                aria-label="More"
                title="Open their progress"
              >
                <MoreHorizontal size={18} aria-hidden="true" />
              </button>
            </header>
            <StaffThread api={api} patient={open.profile} onChange={onChange} />
          </div>
        ) : (
          <p className="mp-pick">Choose a conversation</p>
        )}
      </section>
    </div>
  );
}
