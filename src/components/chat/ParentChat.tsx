import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, Search, Send } from "lucide-react";
import { toast } from "sonner";
import { apiRequest } from "@/lib/api";
import { cn } from "@/lib/utils";

export type ChatRole = "teacher" | "director_of_discipline" | "director_of_studies";

type Conversation = {
  id: string;
  student_id: string;
  student_name: string;
  parent_name: string;
  staff_role: ChatRole;
  staff_unread: number;
  last_message: string | null;
};
type Message = { id: string; sender_type: "parent" | "staff"; body: string; created_at: string };
type Recipient = { parent_id: string; parent_name: string; student_id: string; student_name: string };

const REFRESH_MS = 5000;
const get = <T,>(path: string) => apiRequest<T>(path, { auth: "school" });
const post = <T,>(path: string, body: unknown) =>
  apiRequest<T>(path, { auth: "school", method: "POST", body: JSON.stringify(body) });
const message = (err: unknown) => (err as { message?: string })?.message ?? "Something went wrong";

/** Parent conversations for the signed-in staff member, in one of their roles. */
export function ParentChat({ role }: { role: ChatRole }) {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [filter, setFilter] = useState("");
  const [search, setSearch] = useState("");
  const [recipients, setRecipients] = useState<Recipient[]>([]);
  const [loading, setLoading] = useState(true);
  const bottom = useRef<HTMLDivElement>(null);

  const loadConversations = useCallback(async () => {
    const all = await get<Conversation[]>("/chat/conversations");
    setConversations(all.filter((c) => c.staff_role === role));
  }, [role]);

  useEffect(() => {
    void loadConversations().catch((e) => toast.error(message(e))).finally(() => setLoading(false));
    const timer = setInterval(() => void loadConversations().catch(() => undefined), REFRESH_MS);
    return () => clearInterval(timer);
  }, [loadConversations]);

  useEffect(() => {
    setMessages([]);
    if (!activeId) return;
    let current = true;
    const load = () =>
      get<Message[]>(`/chat/conversations/${activeId}/messages`).then((m) => {
        if (current) setMessages(m);
      });
    void load().catch((e) => toast.error(message(e)));
    const timer = setInterval(() => void load().catch(() => undefined), REFRESH_MS);
    return () => {
      current = false;
      clearInterval(timer);
    };
  }, [activeId]);

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "nearest" });
  }, [messages.length]);

  useEffect(() => {
    if (search.trim().length < 2) {
      setRecipients([]);
      return;
    }
    const timer = setTimeout(() => {
      void get<Recipient[]>(`/chat/recipients?role=${role}&search=${encodeURIComponent(search.trim())}`)
        .then(setRecipients)
        .catch((e) => toast.error(message(e)));
    }, 300);
    return () => clearTimeout(timer);
  }, [search, role]);

  const start = async (r: Recipient) => {
    try {
      const c = await post<Conversation>("/chat/conversations", { student_id: r.student_id, parent_id: r.parent_id, role });
      setSearch("");
      await loadConversations();
      setActiveId(c.id);
    } catch (e) {
      toast.error(message(e));
    }
  };

  const send = async () => {
    const body = text.trim();
    if (!body || !activeId || sending) return;
    setSending(true);
    try {
      const sent = await post<Message>(`/chat/conversations/${activeId}/messages`, { body });
      setMessages((m) => [...m, sent]);
      setText("");
    } catch (e) {
      toast.error(message(e));
    } finally {
      setSending(false);
    }
  };

  const active = conversations.find((c) => c.id === activeId);
  const term = filter.trim().toLowerCase();
  const shown = conversations.filter((c) => !term || `${c.student_name} ${c.parent_name}`.toLowerCase().includes(term));
  const input = "w-full h-9 rounded-md border border-border bg-background px-3 text-sm";

  return (
    <div className="grid lg:grid-cols-3 gap-4 h-[calc(100vh-200px)]">
      <div className="rounded-xl border border-border bg-card overflow-hidden flex flex-col">
        <div className="p-3 border-b border-border space-y-2">
          <label className="relative block">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <input className={cn(input, "pl-9")} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="New chat: type a student's name" />
          </label>
          {recipients.map((r) => (
            <button key={`${r.parent_id}-${r.student_id}`} onClick={() => void start(r)} className="block w-full text-left rounded-md border border-border px-3 py-1.5 text-sm hover:bg-muted">
              {r.parent_name} <span className="text-muted-foreground">· parent of {r.student_name}</span>
            </button>
          ))}
          <input className={input} value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter conversations" />
        </div>
        <div className="flex-1 overflow-y-auto">
          {loading && <Loader2 className="h-5 w-5 animate-spin m-4" />}
          {!loading && shown.length === 0 && <p className="p-4 text-sm text-muted-foreground">No conversations yet.</p>}
          {shown.map((c) => (
            <button key={c.id} onClick={() => setActiveId(c.id)} className={cn("w-full text-left px-4 py-3 border-b border-border hover:bg-muted/50", c.id === activeId && "bg-muted")}>
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-sm truncate">{c.parent_name}</span>
                {c.staff_unread > 0 && <span className="rounded-full bg-primary text-primary-foreground text-xs px-2">{c.staff_unread}</span>}
              </div>
              <div className="text-xs text-muted-foreground truncate">{c.student_name}</div>
              <div className="text-xs truncate">{c.last_message}</div>
            </button>
          ))}
        </div>
      </div>

      <div className="lg:col-span-2 rounded-xl border border-border bg-card overflow-hidden flex flex-col">
        {!active ? (
          <p className="m-auto text-sm text-muted-foreground">Select a conversation.</p>
        ) : (
          <>
            <div className="px-4 py-3 border-b border-border text-sm font-semibold">
              {active.parent_name} <span className="font-normal text-muted-foreground">· parent of {active.student_name}</span>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-2">
              {messages.map((m) => (
                <div key={m.id} className={cn("max-w-[75%] rounded-lg px-3 py-2 text-sm whitespace-pre-wrap", m.sender_type === "staff" ? "ml-auto bg-primary text-primary-foreground" : "bg-muted")}>
                  {m.body}
                  <div className="text-[10px] opacity-70 mt-1">{new Date(m.created_at).toLocaleString()}</div>
                </div>
              ))}
              <div ref={bottom} />
            </div>
            <form className="p-3 border-t border-border flex gap-2" onSubmit={(e) => { e.preventDefault(); void send(); }}>
              <input className={input} value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} placeholder="Type a message" />
              <button disabled={sending || !text.trim()} className="h-9 px-4 rounded-md bg-primary text-primary-foreground text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-50">
                <Send className="h-4 w-4" /> Send
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
