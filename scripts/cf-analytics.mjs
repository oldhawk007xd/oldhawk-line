/* One-off, Dec 2026: turn on Cloudflare Web Analytics for oldhawkline.com with the account key the workflow already
   has, and print what the lantern server (oldhawk-sky) saw so far: one request per page opened. Prints the
   site token, which is public (every page carries it). Prints nothing secret. */
const TOKEN = process.env.CLOUDFLARE_API_TOKEN || "", ACCOUNT = process.env.CLOUDFLARE_ACCOUNT_ID || "";
const say = (...a) => console.log("analytics:", ...a);
const api = async (path, init = {}) => {
  try {
    const r = await fetch(`https://api.cloudflare.com/client/v4${path}`, { ...init, headers: { authorization: `Bearer ${TOKEN}`, "content-type": "application/json" }, signal: AbortSignal.timeout(20000) });
    const j = await r.json().catch(() => ({}));
    return { ok: r.ok && j.success !== false, status: r.status, j };
  } catch (e) { return { ok: false, status: 0, j: { errors: [String(e.message || e)] } }; }
};
const errs = (r) => JSON.stringify((r.j && r.j.errors) || r.j).slice(0, 300);
export async function probe() {
  if (!TOKEN || !ACCOUNT) { say("no Cloudflare secrets"); return; }
  const v = await api("/user/tokens/verify"); say("key", v.ok ? "valid" : `check failed ${v.status} ${errs(v)}`);
  const list = await api(`/accounts/${ACCOUNT}/rum/site_info/list?per_page=50`);
  if (!list.ok) say("web analytics list:", list.status, errs(list));
  const sites = (list.ok && list.j.result) || [];
  say("web analytics sites:", sites.map((s) => `${s.host || (s.ruleset && s.ruleset.zone_name) || "?"} auto=${s.auto_install}`).join(", ") || "none");
  let site = sites.find((s) => /oldhawkline\.com$/i.test(String(s.host || (s.ruleset && s.ruleset.zone_name) || "")));
  if (!site && list.ok) {
    const made = await api(`/accounts/${ACCOUNT}/rum/site_info`, { method: "POST", body: JSON.stringify({ host: "oldhawkline.com", auto_install: false }) });
    if (made.ok) { site = made.j.result; say("web analytics site created"); } else say("web analytics create:", made.status, errs(made));
  }
  if (site) say("SITE_TOKEN", site.site_token, "tag", site.site_tag);
  /* what the lantern server saw, per day */
  const to = new Date(), from = new Date(to - 30 * 864e5);
  const q = `query($a:String!,$f:Time!,$t:Time!){viewer{accounts(filter:{accountTag:$a}){workersInvocationsAdaptive(limit:1000,filter:{scriptName:"oldhawk-sky",datetime_geq:$f,datetime_leq:$t},orderBy:[date_ASC]){sum{requests errors} dimensions{date}}}}}`;
  for (const days of [30, 7]) {
    const f = new Date(to - days * 864e5).toISOString();
    const g = await api("/graphql", { method: "POST", body: JSON.stringify({ query: q, variables: { a: ACCOUNT, f, t: to.toISOString() } }) });
    const rows = g.j && g.j.data && g.j.data.viewer && g.j.data.viewer.accounts[0] && g.j.data.viewer.accounts[0].workersInvocationsAdaptive;
    if (rows) { say(`sky requests per day, last ${days} days:`, rows.map((r) => `${r.dimensions.date}=${r.sum.requests}`).join(" ") || "none"); break; }
    say(`sky metrics (${days}d):`, g.status, JSON.stringify((g.j && g.j.errors) || g.j).slice(0, 300));
  }
  void from;
}
