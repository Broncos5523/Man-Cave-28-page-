"""Staging-only export of direct ESPN IMG URL helpers.

The locked original runtime_*.js modules are preserved byte-for-byte at root.
Only cloned /staging/runtime/ scripts receive one narrowly scoped transport
replacement; original board markup/CSS/timing/data parsers are not edited.
"""
import re
from pathlib import Path

ORIGINAL_HELPER = (
    b"  const imageURL = value => {\n"
    b"    try { return IMAGE_HOSTS.has(new URL(value,location.href).hostname) ? origin+'/proxy?url='+encodeURIComponent(value) : value; }\n"
    b"    catch (_) { return value || ''; }\n"
    b"  };"
)

# imageURL() is called by the approved setImageNode(...), not fetch().
# Only public ESPN image paths are direct. Everything else uses its old proxy.
STAGING_HELPER = (
    b"  const imageURL = value => {\n"
    b"    try {\n"
    b"      const target=new URL(value,location.href);\n"
    b"      if(target.protocol==='https:' && target.hostname==='a.espncdn.com' &&\n"
    b"         !target.port && !target.username && !target.password &&\n"
    b"         /^\\/(?:i\\/|combiner\\/)/.test(target.pathname)) return target.href;\n"
    b"      return IMAGE_HOSTS.has(target.hostname) ? origin+'/proxy?url='+encodeURIComponent(value) : value;\n"
    b"    }\n"
    b"    catch (_) { return value || ''; }\n"
    b"  };"
)

# The approved Red Sox P3 observer sometimes receives a detached IMG node.
# parentNode is null during an asynchronous mutation callback, and passing null
# to proxyImages() causes the legacy $ helper to throw. Use the document as the
# existing fallback, only in the cloned staging runtime. No rendered DOM, stats,
# event frequency or approved Gold Master bytes are changed.
REDSOX_RUNTIME = "runtime_redsox_p3_v7t.js"
REDSOX_DETACHED_IMG_ORIGINAL = b"if(node.tagName==='IMG')proxyImages(node.parentNode);"
REDSOX_DETACHED_IMG_GUARDED = b"if(node.tagName==='IMG')proxyImages(node.parentNode||document);"


# NBA Page 2 preserves the broadcast wording but updates the season/date labels.
NBA2_RUNTIME = "runtime_nba_p2_v7p.js"
NBA2_LABEL_EDITS = (
    (b"if(board!=='page2_nba')setText('.leader-footer',", b"if(board==='page2_nba'){const el=$('.leader-footer',card);if(el)el.textContent=el.textContent.replace(/^20\\d{2}[\\u2013-]\\d{2}\\s+(?:FINAL|LIVE|REGULAR SEASON)/u,feed.context.label+' '+(finalLeaders?'FINAL':'REGULAR SEASON'));}else setText('.leader-footer',"),
    (b"if(board!=='page2_nba'){setText('#seasonLabel,.season span',label);", b"{setText('#seasonLabel,.season span',label);"),
    (b"if(board!=='page2_nba')setText('.team-header span',", b"setText('.team-header span',"),
)

def patch_nba2_labels(updated: bytes):
    for old, new in NBA2_LABEL_EDITS:
        if updated.count(old) != 1:
            raise RuntimeError("NBA Page 2 season label anchor changed")
        updated = updated.replace(old, new, 1)
    return updated

# The original runtime only posts data failures to its parent. On the portrait
# TV that can leave static October values looking current. Keep the original
# layout and expose an unobtrusive status only while data are unverified.
STATUS_ORIGINAL = b"function report(ok,message) {parent.postMessage({type:'mc-live-status',board,ok,msg:message,at:Date.now()},origin);}"
STATUS_VISIBLE = b"""function report(ok,message) {
    parent.postMessage({type:'mc-live-status',board,ok,msg:message,at:Date.now()},origin);
    let badge=document.getElementById('mc-data-freshness');
    const stale=/LAST-GOOD CACHED DATA|SOURCE UNAVAILABLE/i.test(message);
    if(!stale){if(badge)badge.remove();return;}
    if(!badge){badge=document.createElement('div');badge.id='mc-data-freshness';
      Object.assign(badge.style,{position:'fixed',right:'8px',bottom:'8px',zIndex:'2147483647',background:'#000',color:'#ffd56a',border:'1px solid #ffd56a',borderRadius:'4px',padding:'5px 8px',font:'bold 12px Arial',pointerEvents:'none'});
      document.body.append(badge);}
    const stamp=Date.parse(lastFeed?.fetchedAt);
    badge.textContent=/LAST-GOOD/.test(message)?'CACHED DATA - '+(Number.isFinite(stamp)?new Date(stamp).toLocaleString():'TIME UNKNOWN'):'LIVE SOURCE UNAVAILABLE - VERIFY STATS';
  }"""


# The provider may omit the AP poll while returning the separately labeled
# Coaches poll. Do not relabel Coaches as AP or invent AP ranks.
CBB1_RUNTIME = "runtime_cbb_p1_v7k.js"
CFB_RUNTIMES = {"runtime_cfb_p1_v7w.js","runtime_cfb_p2_v8f.js","runtime_cfb_p3_v7x.js"}
def patch_college_labels(updated: bytes, filename: str):
    if filename == CBB1_RUNTIME:
        original = b"AP RANKINGS + LAST COMPLETED TOURNAMENT"
        if updated.count(original) < 1:
            raise RuntimeError("CBB recap label anchor changed")
        updated = updated.replace(original, b"${feed.rankings?.poll?.name==='Coaches Poll'?'COACHES POLL - AP UNAVAILABLE':'AP RANKINGS'} + LAST COMPLETED TOURNAMENT")
        updated = updated.replace(b"${ownRank} AP", b"${ownRank} ${feed.rankings?.poll?.name==='Coaches Poll'?'COACHES':'AP'}")
    if filename in CFB_RUNTIMES:
        # Source type 3 denotes the provider's postseason statistics feed;
        # never describe it as verified regular season statistics.
        updated = updated.replace(b"${finalLeaders?'FINAL':'REGULAR SEASON'}", b"${finalLeaders?'FINAL':feed.context.metricsSeasonType===3?'POSTSEASON FEED':'REGULAR SEASON'}")
        updated = updated.replace(b"${finalLeaders?'FINAL':'LIVE'}", b"${finalLeaders?'FINAL':feed.context.metricsSeasonType===3?'POSTSEASON FEED':'LIVE'}")
        updated = updated.replace(b"['preseason','offseason'].includes(feed.context.mode)?'FINAL':'LIVE'", b"['preseason','offseason'].includes(feed.context.mode)?'FINAL':feed.context.metricsSeasonType===3?'POSTSEASON FEED':'LIVE'")
        if filename == "runtime_cfb_p1_v7w.js":
            updated=updated.replace(b"feed.context.mode==='postseason'?'CURRENT PLAYOFF STATUS':'LAST COMPLETED PLAYOFFS'", b"feed.context.mode==='postseason'?(feed.playoffs?.incomplete?'REPORTED CFP MATCHUPS - OTHERS TBD':'CURRENT PLAYOFF STATUS'):'LAST COMPLETED PLAYOFFS'")
    return updated


# Rewrite only named JavaScript references in generated STAGING board HTML.
# No JS prototype overrides, DOM watchers, injected widgets, CSS or HTML art.
RUNTIME_REF = re.compile(
    rb'''(?P<quote>["'])/(?P<file>runtime(?:_[a-z0-9]+)*\.js)(?=[?"'])'''
)


def clone_staging_runtimes(output: Path):
    source_files = sorted(output.glob("runtime*.js"))
    if len(source_files) < 20:
        raise RuntimeError("Expected approved runtime assets; refusing image routing patch")
    dest = output / "staging" / "runtime"
    dest.mkdir(parents=True, exist_ok=True)
    replaced = 0
    filenames = set()
    for path in source_files:
        original = path.read_bytes()
        count = original.count(ORIGINAL_HELPER)
        if count > 1:
            raise RuntimeError(f"Unexpected multiple imageURL helpers: {path.name}")
        updated = original.replace(ORIGINAL_HELPER, STAGING_HELPER) if count else original
        if path.name == REDSOX_RUNTIME:
            if updated.count(REDSOX_DETACHED_IMG_ORIGINAL) != 1:
                raise RuntimeError("Red Sox observer source anchor changed; refuse staging patch")
            updated = updated.replace(REDSOX_DETACHED_IMG_ORIGINAL,
                                      REDSOX_DETACHED_IMG_GUARDED, 1)
        if updated.count(STATUS_ORIGINAL) == 1:
            updated = updated.replace(STATUS_ORIGINAL, STATUS_VISIBLE, 1)
        if path.name == NBA2_RUNTIME:
            updated = patch_nba2_labels(updated)
        updated = patch_college_labels(updated, path.name)
        if count:
            replaced += 1
        (dest / path.name).write_bytes(updated)
        if path.read_bytes() != original:
            raise RuntimeError(f"Original runtime mutated: {path.name}")
        filenames.add(path.name)
    if replaced < 20:
        raise RuntimeError(f"Too few verified exact-helper replacements: {replaced}")
    return filenames, replaced


def rewrite_staging_script_links(html: bytes, filenames):
    used = []
    def substitute(match):
        name = match.group("file").decode("ascii")
        if name not in filenames:
            raise RuntimeError(f"Unverified runtime script referenced: {name}")
        used.append(name)
        return match.group("quote") + b"/staging/runtime/" + match.group("file")
    rewritten = RUNTIME_REF.sub(substitute, html)
    return rewritten, used
