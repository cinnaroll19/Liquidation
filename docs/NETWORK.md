# Network (`js/network.js`)

> 中文摘要：開房的人是 Host，規則只在 Host 上算；對方只送操作，並在本機先預測移動。同一個瀏覽器的兩個分頁不用網路也能互連。改了快照的欄位就要把 `PROTO` 和 `PREFIX` 一起加一號。

## Who does what

- **Host**: runs `Sim` for both players and sends the result.
- **Guest**: sends its input, shows the host's state, and predicts its own movement so that it feels immediate.
- **PeerJS**: its public server only introduces the two browsers to each other. After that the data goes directly between them, or through a TURN relay if no direct way exists.
- **BroadcastChannel**: a second way in, for two tabs of the same browser. It needs no network, which is what the tests use.

There is no game server. The host could change the rules, and the guest receives the complete state, including what fog hides. That is acceptable between friends, not for ranked play.

## Using it

```js
CD.Net.onState = (level, text, code) => {};    // level is 'wait', 'ok', 'warn' or 'bad'; code appears once the room is open
CD.Net.onOpen  = link => {};                  // connected; link.kind says how
CD.Net.onMsg   = message => {};               // any JSON object from the other side: check it before use
CD.Net.onLost  = reason => {};
CD.Net.host();  CD.Net.join('12345');  CD.Net.send({ t: 'hello' });  CD.Net.close();
```

[`examples/room-chat.html`](../examples/room-chat.html) is a complete page that uses nothing else from the game.

## Messages

| `t` | From | Contents |
|---|---|---|
| `start` | Host | Protocol number, the map, the host's name |
| `s` | Host, about 30 times a second | Snapshot (`Net.pack`) and time |
| `e` | Host, at once | Events and a snapshot |
| `c` | Guest | A command. Movement is a list of inputs with durations, sent about 40 times a second and replayed in order by the host |
| `name`, `ask`, `again` | Either | Name, request, rematch |
| `bye`, `full` | Either | Leaving, room already taken |

After 9 seconds without any message the connection counts as lost. A browser tab in the background gets no animation frames, so a small worker keeps the host running.

**Prediction** (`Pred` in `js/game.js`): the guest runs the same `drive()` function as the host and corrects itself when a snapshot says otherwise. **Interpolation** (`Buf`): the opponent is shown slightly in the past. **Lag compensation**: the host checks shots against where the target was on the guest's screen.

## Changing the snapshot

`pack` turns the state into nested arrays without names, and `unpack` reads them by position. A page with another layout would misread them, so:

1. Change `pack` and `unpack` together.
2. Raise the number in both `PROTO` and `PREFIX`. Rooms of different versions then cannot meet, and the `start` message is a second check.
3. Run `npm run protocol` to record the new layout, and commit the file it changes.

`npm test` fails if the layout changes without a new number.

## Relay servers

`ICE` at the top of the file lists the default STUN and TURN servers. `tools/turn-worker.js` is a Cloudflare Worker that hands out short-lived credentials for your own TURN key; put its address in `TURN_URL`. **Keys belong in the Worker's secrets, never in this repository.** Add `?relay=1` to the page address to force the relay and test it.
