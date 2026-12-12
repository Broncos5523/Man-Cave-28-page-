"""Keep the Cloudflare staging player's browser-local state calls on-device."""

ANCHOR = "async function request(url,options={}){"
MARKER = "/* MC_BROWSER_LOCAL_PLAYER_STATE */"
LOCAL = """/* MC_BROWSER_LOCAL_PLAYER_STATE */
    // These Cloudflare routes acknowledge browser-local state; they never
    // persist it remotely. Keep the original localStorage writer authoritative.
    const localMethod=String(options.method||'GET').toUpperCase();
    if(url==='/staging/api/state'&&localMethod==='GET')return {spots:{},playback:{}};
    if((url==='/staging/api/state'||url==='/staging/api/heartbeat')&&localMethod==='POST')
      return {ok:true,storage:'browser-local'};
    """


def local_player_transport(source):
    if MARKER in source:
        raise ValueError("Player local transport is already installed")
    if source.count(ANCHOR) != 1:
        raise ValueError("Original player request helper changed")
    for required in ("'/staging/api/state'", "'/staging/api/heartbeat'",
                     "localStorage.setItem(STORAGE,JSON.stringify(store))", "const DUR=30000;"):
        if required not in source:
            raise ValueError("Original player local-state contract changed")
    return source.replace(ANCHOR, ANCHOR + LOCAL, 1)
