import { useEffect, useState } from "react";
import { CheckCircle2, Clock, Flag, Hourglass, LifeBuoy, MessageSquareReply, RotateCcw, ScrollText, Send, XCircle } from "lucide-react";
import { ROLE_LABEL, fmtDateTime, timeAgo, type Ticket } from "../../lib/core";
import { useSearchParam } from "../../lib/hooks";
import { matchesStructuredQuery, useUrlTableState } from "../../lib/query";
import { publicListings, ticketActivity, useStore, userById, type Result } from "../../lib/store";
import { fmtHours } from "../../lib/insights";
import { Avatar, Badge, Button, Callout, Card, DataToolbar, Drawer, EmptyState, Field, Metric, PHOTOS, PageHeader, Rows, TablePaginationBar, Tabs, Textarea, useToast } from "../../components/kit";
import { useWorkspace } from "../Workspace";
import { TICKET_STATE, TicketThread } from "../parts";
type STab = "open" | "appeals" | "answered" | "closed";
const MOD_WORD = { ok: "No issues", warned: "Warned · still shown", hidden: "Hidden from buyers" } as const;
const lastText = (t: Ticket) => (t.replies.length ? t.replies[t.replies.length - 1].text : t.message);
/** /admin/support — support requests and moderation appeals, kept apart from the audit trail. */
export function SupportPage({ embedded = false }: { embedded?: boolean }) {
    const { guide, go } = useWorkspace();
    const { db } = useStore();
    const focus = useSearchParam("id");
    const [tab, setTab] = useState<STab>("open");
    const table = useUrlTableState({ defaultLimit: 20, paramPrefix: "tk" });
    const [openId, setOpenId] = useState<string | null>(focus);
    useEffect(() => { if (focus)
        setOpenId(focus); }, [focus]);
    const all = [...db.tickets].sort((a, b) => ticketActivity(b).localeCompare(ticketActivity(a)));
    const match = (t: Ticket, s: STab) => (s === "open" ? t.status === "open" : s === "appeals" ? t.kind === "appeal" && t.status !== "closed" : s === "answered" ? t.status === "answered" : t.status === "closed");
    const list = all
        .filter((t) => match(t, tab))
        .filter((t) => {
            const u = userById(db, t.userId);
            return matchesStructuredQuery(table.parsed, {
                text: `${t.id} ${t.subject} ${t.message} ${u?.name ?? ""} ${u?.org ?? ""} ${u?.email ?? ""}`,
                fields: { kind: t.kind, status: t.status, role: u?.role },
                date: ticketActivity(t),
            });
        });
    const ordered = tab === "open" ? [...list].reverse() : list;
    const paged = ordered.slice((table.page - 1) * table.limit, table.page * table.limit);
    const firstReplies = all.flatMap((t) => { const r = t.replies.find((x) => x.role === "admin"); return r ? [(new Date(r.at).getTime() - new Date(t.at).getTime()) / 3.6e6] : []; });
    const avgReply = firstReplies.length ? firstReplies.reduce((a, x) => a + x, 0) / firstReplies.length : null;
    const count = (s: STab) => all.filter((t) => match(t, s)).length;
    return (<div className="space-y-6">
      {!embedded && <PageHeader guide={guide} title="Support inbox" description="Questions from growers and evaluators, plus appeals against moderation decisions. Kept apart from the audit trail so nothing waits unseen." actions={<Button variant="outline" icon={ScrollText} onClick={() => go("audit")}>Audit trail</Button>}/>}
      <div className="grid grid-cols-2 gap-2.5 sm:gap-3 xl:grid-cols-4">
        <Metric label="Need a reply" value={count("open")} icon={LifeBuoy} tone={count("open") ? "amber" : "green"} hint={count("open") ? "Oldest first in the list" : "All answered"} onClick={() => { setTab("open"); table.setPage(1); }}/>
        <Metric label="Open appeals" value={count("appeals")} icon={Flag} tone={count("appeals") ? "red" : "green"} hint="From warned or hidden stores" onClick={() => { setTab("appeals"); table.setPage(1); }}/>
        <Metric label="Waiting on them" value={count("answered")} icon={Hourglass} tone="blue" hint="You replied · they haven't yet" onClick={() => { setTab("answered"); table.setPage(1); }}/>
        <Metric label="First reply" value={fmtHours(avgReply)} icon={Clock} tone="violet" hint="Average time to your first answer" info="From when a request arrives to the administrator's first reply."/>
      </div>
      <Card className="overflow-hidden p-0">
        <DataToolbar
          q={table.q}
          onQChange={table.setQ}
          placeholder="Search name, store or filter (kind:appeal)"
          syntaxHint="Try kind:appeal, role:grower, or after:2026-12-01"
          onAddToken={table.addToken}
          onRemoveToken={table.removeToken}
          onClearAll={table.clearQuery}
          filterGroups={[
            { key: "kind", label: "Type", options: [{ value: "support", label: "Support" }, { value: "appeal", label: "Appeal" }] },
            { key: "role", label: "Sender role", options: [{ value: "grower", label: "Grower" }, { value: "evaluator", label: "Evaluator" }] },
          ]}
          left={<Tabs value={tab} onChange={(next) => { setTab(next); table.setPage(1); }} items={[{ id: "open", label: "Needs a reply", count: count("open") }, { id: "appeals", label: "Appeals", count: count("appeals") }, { id: "answered", label: "Waiting on them", count: count("answered") }, { id: "closed", label: "Closed", count: count("closed") }]}/>}
        />
        {paged.length ? (<>
          <ul className="divide-y divide-line">
            {paged.map((t) => {
                  const u = userById(db, t.userId);
                  const st = TICKET_STATE[t.status];
                  return (<li key={t.id}>
                  <button onClick={() => setOpenId(t.id)} className="flex w-full items-start gap-3 px-4 py-3.5 text-left transition hover:bg-emerald-50/35">
                    <Avatar name={u?.name ?? "User"} size={40}/>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge tone={t.kind === "appeal" ? "red" : "blue"} icon={t.kind === "appeal" ? Flag : LifeBuoy}>{t.kind === "appeal" ? "Appeal" : "Support"}</Badge>
                        <span className="font-mono text-[11px] text-stone-500">{t.id}</span>
                        {t.kind === "support" && t.category && <span className="truncate text-[11px] text-stone-500">· {t.category}</span>}
                      </div>
                      <p className="mt-1 truncate text-sm font-bold text-forest-900">{t.subject}</p>
                      <p className="line-clamp-1 text-xs text-stone-600">{lastText(t)}</p>
                      <p className="mt-1 truncate text-[11px] text-stone-500">{u?.name} · {u ? ROLE_LABEL[u.role] : "User"} · {u?.org}</p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1.5">
                      <Badge tone={t.status === "closed" && t.outcome === "upheld" ? "gray" : st.tone} dot>{t.status === "closed" && t.outcome ? (t.outcome === "reinstated" ? "Reinstated" : "Decision kept") : st.admin}</Badge>
                      <span className="text-[11px] text-stone-500">{timeAgo(ticketActivity(t))}</span>
                      {t.replies.length > 0 && <span className="text-[11px] text-stone-500">{t.replies.length} repl{t.replies.length === 1 ? "y" : "ies"}</span>}
                    </div>
                  </button>
                </li>);
              })}
          </ul>
          <TablePaginationBar page={table.page} limit={table.limit} total={ordered.length} onPageChange={table.setPage} onLimitChange={table.setLimit} pageSizes={[10, 20, 50]} noun="requests"/>
        </>) : (<div className="p-6"><EmptyState icon={LifeBuoy} title={table.q ? "Nothing matches" : tab === "closed" ? "No closed requests yet" : "You're all caught up"} description={tab === "appeals" ? "Growers can appeal from their store's moderation notice." : "Messages from anyone's “Ask for help” button land here."}/></div>)}
      </Card>
      <TicketDrawer t={db.tickets.find((t) => t.id === openId) ?? null} onClose={() => setOpenId(null)}/>
    </div>);
}
function TicketDrawer({ t, onClose }: {
    t: Ticket | null;
    onClose: () => void;
}) {
    const { db, actions } = useStore();
    const toast = useToast();
    const [text, setText] = useState("");
    const [touched, setTouched] = useState(false);
    useEffect(() => { setText(""); setTouched(false); }, [t?.id]);
    const u = t ? userById(db, t.userId) : undefined;
    const appeal = t?.kind === "appeal";
    const report = t?.reportId ? db.reports.find((r) => r.id === t.reportId) : undefined;
    const listing = t ? db.listings.find((l) => l.operatorId === t.userId) : undefined;
    const isPublic = !!t && publicListings(db).some((l) => l.operatorId === t.userId);
    const err = text.trim().length < (appeal ? 10 : 2) ? (appeal ? "Write at least 10 characters — the grower sees this message." : "Write a reply first.") : "";
    const run = async (fn: () => Promise<Result>, needsText = true) => {
        setTouched(true);
        if (needsText && err)
            return;
        const r = await fn();
        toast(r.ok ? { title: "Done", description: r.message } : { title: "Not saved", description: r.error, tone: "error" });
        if (r.ok) {
            setText("");
            setTouched(false);
        }
    };
    const footer = t && t.status !== "closed" ? (appeal ? (<>
      <Button variant="ghost" size="sm" icon={MessageSquareReply} className="mr-auto" onClick={() => run(async () => await actions.replyTicket(t.id, text))}>Ask a question</Button>
      <Button variant="outline" size="sm" icon={XCircle} onClick={() => run(async () => await actions.decideAppeal(t.id, "uphold", text))}>Keep decision</Button>
      <Button size="sm" icon={RotateCcw} onClick={() => run(async () => await actions.decideAppeal(t.id, "reinstate", text))}>Reinstate store</Button>
    </>) : (<>
      <Button variant="outline" size="sm" icon={CheckCircle2} className="mr-auto" onClick={() => run(async () => await actions.closeTicket(t.id, text), false)}>Close as resolved</Button>
      <Button size="sm" icon={Send} onClick={() => run(async () => await actions.replyTicket(t.id, text))}>Send reply</Button>
    </>)) : undefined;
    return (<Drawer open={!!t} onClose={onClose} width="max-w-2xl" title={t?.subject ?? ""} subtitle={t && `${t.kind === "appeal" ? "Appeal" : "Support request"} · ${t.id} · ${TICKET_STATE[t.status].admin}`} footer={footer}>
      {t && (<div className="space-y-5">
          <div className="flex items-center gap-3 rounded-3xl bg-white p-4 ring-1 ring-line">
            <Avatar name={u?.name ?? "User"} size={48}/>
            <div className="min-w-0 flex-1">
              <p className="truncate font-bold text-forest-900">{u?.name}</p>
              <p className="truncate text-xs text-stone-500">{u ? ROLE_LABEL[u.role] : "User"} · {u?.serialId} · {u?.org}</p>
              <p className="truncate text-xs text-stone-500">{u?.email}</p>
            </div>
            <Badge tone={t.kind === "appeal" ? "red" : "blue"} icon={t.kind === "appeal" ? Flag : LifeBuoy}>{t.kind === "appeal" ? (t.appealType === "fixed" ? "Says it's fixed" : "Disagrees") : t.category ?? "Support"}</Badge>
          </div>
          {appeal && report && (<section className="space-y-2">
              <p className="text-sm font-bold text-forest-900">What the appeal is about</p>
              <div className="overflow-hidden rounded-3xl bg-white ring-1 ring-line">
                <div className="p-4">
                  <p className="text-[11px] font-semibold text-stone-500">Buyer report {report.id} · {fmtDateTime(report.createdAt)} · via the {report.source === "mobile" ? "app" : "website"}</p>
                  <p className="mt-1 text-sm font-semibold text-forest-900">{report.reason}</p>
                  <p className="mt-1 text-sm leading-relaxed text-stone-600">“{report.details}”</p>
                </div>
                {listing && (<div className="flex items-center gap-3 border-t border-line p-3">
                    <img src={PHOTOS[listing.photo]} alt="" className="h-12 w-12 shrink-0 rounded-xl object-cover"/>
                    <Rows className="min-w-0 flex-1 border-0 p-0" rows={[["Decision", report.action ?? "—"], ["Store now", MOD_WORD[listing.moderation]], ["Shown to buyers", isPublic ? "Yes" : "No"]]}/>
                  </div>)}
              </div>
            </section>)}
          <section className="space-y-2">
            <p className="text-sm font-bold text-forest-900">Conversation</p>
            <TicketThread t={t} viewer="admin"/>
          </section>
          {t.status === "closed" ? (<Callout tone={t.outcome === "upheld" ? "gray" : "green"} title={t.outcome === "reinstated" ? "Store reinstated" : t.outcome === "upheld" ? "Decision kept" : "Closed"}>{t.resolution ?? "Closed without a note."}{t.closedAt ? ` · ${fmtDateTime(t.closedAt)}` : ""}</Callout>) : (<Field label={appeal ? "Message to the grower" : "Your reply"} htmlFor="tk-reply" required={appeal} error={touched ? err : ""} hint={appeal ? "Sent with your decision. Reinstating removes the warning or shows the store again." : "They're notified and can answer from their Help page."}>
              <Textarea id="tk-reply" value={text} maxLength={600} onChange={(e) => setText(e.target.value)} error={touched ? err : ""} placeholder={appeal ? "e.g. Thanks — the price and stock now match. Your store is back to normal." : "e.g. Thanks for asking. Here's what to do next…"}/>
            </Field>)}
        </div>)}
    </Drawer>);
}
