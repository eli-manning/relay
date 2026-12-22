import { lua, lauxlib, lualib, to_luastring, to_jsstring } from 'fengari'
self.onmessage = ({ data }) => {
  const L = lauxlib.luaL_newstate(), lines = []
  try {
    lualib.luaL_openlibs(L)
    lua.lua_pushjsfunction(L, state => {
      const row = [], n = lua.lua_gettop(state)
      for (let i = 1; i <= n; i++) row.push(to_jsstring(lauxlib.luaL_tolstring(state, i)))
      lines.push(row.join('\t'))
      return 0
    })
    lua.lua_setglobal(L, to_luastring('print'))
    if (lauxlib.luaL_dostring(L, to_luastring(data))) lines.push(lua.lua_tojsstring(L, -1))
  } catch (e) { lines.push(String(e)) }
  finally { lua.lua_close(L) }
  postMessage(lines.join('\n') || 'Finished. Use print() to see output.')
}
