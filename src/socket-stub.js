/*
 * Stand-in for the socket.io client inside the editor frame (replaces
 * web-apps/vendor/socketio/socket.io.min.js). There is no Document Server:
 * every message the editor sends goes to the page that embeds the editor
 * (editor.html, the parent window, same origin), which answers like one.
 */
(function () {
  function makeSocket(opts) {
    var handlers = {};
    var host = window.parent && window.parent.__eoHost;
    function fire(evt) {
      var args = Array.prototype.slice.call(arguments, 1);
      (handlers[evt] || []).slice().forEach(function (fn) {
        try { fn.apply(null, args); } catch (e) { console.error("[socket-stub]", evt, e); }
      });
    }
    var manager = {
      opts: (opts && opts) || {},
      on: function () { return manager; },
      off: function () { return manager; },
      reconnectionAttempts: function () { return manager; },
      reconnectionDelay: function () { return manager; },
      reconnectionDelayMax: function () { return manager; },
      setOpenToken: function () {},
      setSessionToken: function () {},
    };
    var socket = {
      id: "local",
      connected: false,
      auth: (opts && opts.auth) || {},
      io: manager,
      on: function (evt, fn) { (handlers[evt] = handlers[evt] || []).push(fn); return socket; },
      off: function () { return socket; },
      emit: function (evt, data) {
        if (evt === "message" && host) host.fromEditor(socket, data);
        return socket;
      },
      send: function (data) { return socket.emit("message", data); },
      connect: function () { return socket; },
      open: function () { return socket; },
      disconnect: function () { socket.connected = false; fire("disconnect", "io client disconnect"); return socket; },
      close: function () { return socket.disconnect(); },
      // Called by the host to deliver a server message.
      deliver: function (msg) { fire("message", msg); },
    };
    setTimeout(function () {
      if (!host) { console.error("[socket-stub] no host page (__eoHost) found"); return; }
      socket.connected = true;
      fire("connect");
      host.connected(socket, socket.auth && socket.auth.data);
    }, 0);
    return socket;
  }
  function io(a, b) { return makeSocket(typeof a === "object" ? a : b); }
  io.io = io;
  io.connect = io;
  window.io = io;
  if (typeof define === "function" && define.amd) define(function () { return io; });
})();
