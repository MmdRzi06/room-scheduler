"use strict";
const $ = id => document.getElementById(id);
const days = ["Saturday", "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
const weeks = Array.from({length: 9}, (_, i) => i + 1);
const colors = [
  ["#249477","#daf2e8","#135b48"], ["#8270ca","#ede8fc","#503c90"],
  ["#db8437","#ffedd8","#854713"], ["#4889cc","#e1efff","#20538a"],
  ["#d36f8f","#fce5ed","#8f3456"], ["#879b38","#eef4d4","#4a611d"]
];
const icon = id => '<svg aria-hidden="true"><use href="#'+id+'"/></svg>';
const esc = value => String(value).replace(/[&<>"']/g, c =>
  ({"&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"})[c]);
const pad = n => String(n).padStart(2, "0");
const clock = n => pad(Math.floor(n/60)) + ":" + pad(n%60);
const minutes = s => Number(s.slice(0,2))*60 + Number(s.slice(3));
const range = e => e.start + " – " + e.end;
const description = e => "Week " + e.week + " · " + days[e.day-1] + " · " + range(e);
const byTime = (a,b) => a.week-b.week || a.day-b.day || a.start.localeCompare(b.start) || a.id-b.id;
let data = {rooms:[], events:[]};
let week = 1, room = null, agenda = matchMedia("(max-width: 720px)").matches;
let lastAction, timer, busy = false, loaded = false;

function color(name) {
  const [accent,bg,text] = colors[data.rooms.indexOf(name) % colors.length];
  return '--accent:'+accent+';--bg:'+bg+';--text:'+text;
}
function notice(text) {
  clearTimeout(timer);
  $("toast").textContent = text;
  $("toast").hidden = false;
  timer = setTimeout(() => $("toast").hidden = true, 3300);
}
function sidebar(open) {
  $("side").classList.toggle("open", open);
  $("shade").hidden = !open;
}
async function request(change) {
  const res = await fetch("/api", change ? {
    method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(change)
  } : {});
  const result = await res.json();
  if (!res.ok) {
    const error = new Error(result.error);
    error.conflicts = result.conflicts;
    throw error;
  }
  return result;
}
async function refresh() {
  if (busy || $("modal").open) return;
  busy = true;
  try {
    const next = await request();
    if (!loaded || JSON.stringify(data) !== JSON.stringify(next)) {
      data = next;
      if (!loaded && data.events.length) week = Math.min(...data.events.map(e => e.week));
      loaded = true;
      render(true);
    }
  } catch (error) {
    notice("Could not load the schedule. " + error.message);
  } finally {busy = false}
}
function selectWeek(n) {
  week = n;
  sidebar(false);
  render(true);
}
function selectRoom(name) {
  room = name;
  sidebar(false);
  render(true);
}
function roomRow(name) {
  const row = document.createElement("div");
  row.className = "room" + (room === name ? " active" : "");
  const all = name === null;
  const tag = all ? icon("rooms-icon") : '<i class="dot" style="'+color(name)+'"></i>';
  row.innerHTML = '<button aria-pressed="'+(room===name)+'">'+tag+'<span>'+esc(name ?? "All rooms")+'</span></button>';
  row.firstChild.onclick = () => selectRoom(name);
  if (!all) {
    row.firstChild.title = name;
    for (const [style, label, symbol, action] of [
      ["rename", "Rename", "pencil", renameRoom],
      ["remove", "Delete", "trash", deleteRoom]
    ]) {
      const button = document.createElement("button");
      button.className = "icon " + style;
      button.title = label + " " + name;
      button.setAttribute("aria-label", button.title);
      button.innerHTML = icon(symbol);
      button.onclick = () => action(name);
      row.append(button);
    }
  }
  return row;
}
function render(jump=false, target=null) {
  if (!data.rooms.includes(room)) room = null;
  const visible = data.events.filter(e => room === null || room === e.room);
  const items = visible.filter(e => e.week === week).sort(byTime);
  $("heading").textContent = "Week " + week;
  $("back").disabled = week===1;
  $("forward").disabled = week===9;
  $("weeks").replaceChildren(...weeks.map(n => {
    const b = document.createElement("button");
    b.textContent = n;
    b.setAttribute("aria-label", "Week " + n);
    b.setAttribute("aria-pressed", n === week);
    if (visible.some(e => e.week===n)) b.className = "occupied";
    b.onclick = () => selectWeek(n);
    return b;
  }));
  $("rooms").replaceChildren(...[null,...data.rooms].map(roomRow));
  $("summary").innerHTML = '<strong>'+esc(room ?? 'All rooms')+'</strong><i></i>'+
    items.length+' reservation'+(items.length===1 ? '' : 's');
  $("week-view").setAttribute("aria-pressed", !agenda);
  $("agenda-view").setAttribute("aria-pressed", agenda);
  $("empty").hidden = data.rooms.length>0;
  $("free").disabled = !data.rooms.length;
  $("check").disabled = !data.rooms.length;
  $("remove-name").disabled = !data.events.length;
  const listMode = agenda && data.rooms.length>0;
  $("grid").className = listMode ? "agenda" : "grid";
  if (listMode) drawAgenda(items);
  else drawWeek(items);
  if (jump) {
    const start = target?.start ?? items[0]?.start ?? "08:00";
    const hour = parseFloat(getComputedStyle($("grid")).getPropertyValue("--hour"));
    $("scroll").scrollTop = listMode ? 0 : Math.max(0, minutes(start)/60 - .65)*hour;
    $("scroll").scrollLeft = 0;
    if (target) {
      const match = items.find(e => e.room===target.room && e.day===target.day && e.start===target.start);
      if (match) $("event-"+match.id)?.scrollIntoView({block:"center",inline:"center"});
    }
  }
}
function bookingButton(e, isList) {
  const b = document.createElement("button");
  b.id = "event-"+e.id;
  b.title = e.name+" · "+e.room+" · "+description(e);
  b.setAttribute("aria-label", b.title);
  b.style.cssText = color(e.room);
  b.onclick = ev => {ev.stopPropagation(); details(e)};
  if (isList) {
    b.className = "agenda-row";
    b.innerHTML = '<time>'+range(e)+'</time><i class="dot"></i><b>'+esc(e.name)+'</b><span>'+esc(e.room)+'</span>';
  } else {
    const duration = minutes(e.end)-minutes(e.start);
    b.className = "event" + (duration<16 ? " tiny" : duration<54 ? " compact" : "");
    b.style.top = (minutes(e.start)/14.4)+"%";
    b.style.height = "calc("+(duration/14.4)+"% - 2px)";
    b.innerHTML = '<b>'+esc(e.name)+'</b><span>'+range(e)+'</span><span>'+esc(e.room)+'</span>';
  }
  return b;
}
function drawAgenda(items) {
  const grid = $("grid");
  grid.replaceChildren();
  if (!items.length) grid.innerHTML = "<p>No reservations this week.</p>";
  days.forEach((day,i) => {
    const events = items.filter(e => e.day===i+1);
    if (!events.length) return;
    const h = document.createElement("h3");
    h.textContent = day;
    grid.append(h, ...events.map(e => bookingButton(e,true)));
  });
}
// Only split column width among overlapping bookings in the same time cluster.
function placeEvents(column, events) {
  let group = [], ends = [], last = "";
  function flush() {
    const width = 100/ends.length;
    for (const {e,lane} of group) {
      const b = bookingButton(e,false);
      b.style.left = "calc("+lane*width+"% + 2px)";
      b.style.width = "calc("+width+"% - 4px)";
      column.append(b);
    }
    group = []; ends = []; last = "";
  }
  for (const e of events) {
    if (group.length && e.start >= last) flush();
    let lane = ends.findIndex(t => t<=e.start);
    if (lane<0) lane = ends.length;
    ends[lane] = e.end;
    if (e.end>last) last = e.end;
    group.push({e,lane});
  }
  if (group.length) flush();
}
function drawWeek(items) {
  const grid = $("grid");
  const groups = days.map((_,i) => items.filter(e => e.day === i+1));
  grid.innerHTML = '<div class="axis-label">24 HR</div>' + days.map((d,i) =>
    '<div class="day">'+d+(groups[i].length?' <small>'+groups[i].length+'</small>':'')+'</div>').join("")+
    '<div class="axis">'+Array.from({length:24},(_,i) =>
      '<span style="top:'+(100*i/24)+'%">'+pad(i)+':00</span>').join("")+'</div>';
  groups.forEach((events,i) => {
    const col = document.createElement("div");
    col.className = "column";
    col.onclick = ev => {
      const r = col.getBoundingClientRect();
      const t = Math.min(1425,Math.max(0,Math.floor((ev.clientY-r.top)*96/r.height)*15));
      booking({day:i+1,start:clock(t),end:clock(Math.min(1439,t+60))});
    };
    placeEvents(col,events);
    grid.append(col);
  });
}
function clearFeedback() {
  $("feedback").hidden = true;
  $("feedback").replaceChildren();
  $("error").textContent = "";
}
function matchList(events) {
  return '<ul class="match-list">'+events.map(e =>
    '<li><b>'+esc(e.name)+' · '+esc(e.room)+'</b><small>#'+e.id+' · '+description(e)+'</small></li>'
  ).join("")+'</ul>';
}
function showConflicts(events) {
  const count = events.length;
  const feedback = $("feedback");
  feedback.innerHTML = count
    ? '<div class="outcome warning">'+count+' conflicting reservation'+(count===1?'':'s')+'</div>'+matchList(events)
    : '<div class="outcome">No conflicts. This window is available.</div>';
  feedback.hidden = false;
  feedback.scrollIntoView({block:"nearest"});
}
function modal(title,html,button,action,danger=false,onEdit=null) {
  sidebar(false);
  $("modal-title").textContent = title;
  $("fields").innerHTML = html;
  clearFeedback();
  $("edit").hidden = !onEdit;
  $("edit").onclick = onEdit;
  $("submit").textContent = button;
  $("submit").className = danger ? "primary danger" : "primary";
  $("submit").disabled = false;
  $("submit").parentElement.hidden = !button;
  lastAction = action;
  if (!$("modal").open) $("modal").showModal();
  $("modal").scrollTop = 0;
  $("fields").querySelector("input,select")?.focus();
}
$("fields").oninput = clearFeedback;
$("form").onsubmit = async ev => {
  ev.preventDefault();
  if (!lastAction || busy || $("submit").disabled) return;
  const fields = Object.fromEntries(new FormData(ev.target));
  clearFeedback();
  $("submit").disabled = true;
  const controls = $("fields").querySelectorAll("input,select");
  for (const control of controls) control.disabled = true;
  try {await lastAction(fields)}
  catch (error) {
    if (error.conflicts) showConflicts(error.conflicts);
    else $("error").textContent = error.message;
  } finally {
    for (const control of controls) control.disabled = false;
    $("submit").disabled = false;
  }
};
async function save(change, message) {
  busy = true;
  try {
    data = await request(change);
    if (change.action === "add-room") room = change.room;
    if (change.action === "edit-room" && room === change.room) room = change.new_name;
    const bookingChanged = change.action === "reserve" || change.action === "edit";
    if (bookingChanged) {
      week = change.week;
      if (room!==null) room = change.room;
    }
    $("modal").close();
    render(true, bookingChanged ? change : null);
    notice(message);
  } finally {busy=false}
}
function addRoom() {
  modal("Add room", '<label>Room name<input name="room" required maxlength="120" placeholder="e.g. Studio A"></label>',
    "Add room", f => save({action:"add-room",room:f.room.trim()},"Room added"));
}
function renameRoom(name) {
  modal("Rename room", '<label>Room name<input name="new_name" required maxlength="120" value="'+esc(name)+'"></label>',
    "Save changes", f => {
      const newName = f.new_name.trim();
      if (!newName) throw new Error("Enter a room name.");
      if (newName === name) return $("modal").close();
      return save({action:"edit-room",room:name,new_name:newName},"Room renamed");
    });
}
function deleteRoom(name) {
  const count = data.events.filter(e => e.room===name).length;
  modal("Delete room?",'<p>Deleting <b>'+esc(name)+'</b> will also remove '+count+' reservation'+(count===1?'':'s')+
    ' across all nine weeks. This cannot be undone.</p>',"Delete room",
    () => save({action:"remove-room",room:name},"Room deleted"),true);
}
function details(e) {
  modal("Reservation #"+e.id,'<h2>'+esc(e.name)+'</h2><p>'+esc(e.room)+'</p><p>'+description(e)+'</p>',
    "Delete", () => {
      modal("Delete reservation?",'<p>Remove <b>'+esc(e.name)+'</b> from '+esc(e.room)+'?</p><p>'+description(e)+'</p>',
        "Delete", () => save({action:"remove",room:e.room,id:e.id},"Reservation deleted"),true);
    },true,() => booking(e));
}
function select(label,key,values,selected) {
  return '<label>'+label+'<select name="'+key+'">'+values.map(([value,text]) =>
    '<option value="'+esc(value)+'"'+(selected===value?' selected':'')+'>'+esc(text)+'</option>').join("")+'</select></label>';
}
function timeFields(initial, fixedRoom = false) {
  const selected = initial.room ?? room ?? data.rooms[0];
  const roomField = fixedRoom
    ? '<label>Room<input name="room" readonly value="'+esc(selected)+'"></label>'
    : select("Room","room",data.rooms.map(r => [r,r]),selected);
  return roomField+
    '<div class="pair">'+select("Week","week",weeks.map(w => [w,"Week "+w]),initial.week ?? week)+
    select("Day","day",days.map((d,i) => [i+1,d]),initial.day ?? 1)+'</div>'+
    '<div class="pair"><label>Start<input required type="time" name="start" value="'+(initial.start ?? "09:00")+'"></label>'+
    '<label>End<input required type="time" name="end" value="'+(initial.end ?? "10:00")+'"></label></div>';
}
function readTimes(fields) {
  fields.week = Number(fields.week);
  fields.day = Number(fields.day);
  if (fields.start>=fields.end) throw new Error("End time must be after start time.");
}
function booking(initial={}) {
  if (!data.rooms.length) return addRoom();
  const editing = initial.id != null;
  const html = '<label>Reservation name<input name="name" required maxlength="200" value="'+esc(initial.name ?? "")+'" placeholder="e.g. Design review"></label>'+
    timeFields(initial, editing)+
    (editing ? '' : '<label class="check"><input type="checkbox" name="repeat">Repeat across all 9 weeks</label>');
  modal(editing ? "Edit reservation #"+initial.id : "New reservation",html,
    editing ? "Save changes" : "Save reservation", f => {
      readTimes(f);
      if (editing) return save({...f,action:"edit",id:initial.id},"Reservation updated");
      return save({...f,action:"reserve",repeat:!!f.repeat},f.repeat?"Reserved for all 9 weeks":"Reservation saved");
    });
}
function availability(find) {
  const html = timeFields({end:"17:00"}) + (find
    ? '<label>Duration in minutes<input type="number" required name="duration" min="1" max="1439" value="60"></label>'
    : '');
  modal(find ? "Find free time" : "Check conflicts", html,
    find ? "Find earliest slot" : "Check window", async f => {
      readTimes(f);
      const active = lastAction;
      if (find) {
        const {slot} = await request({...f,action:"free",duration:Number(f.duration)});
        if (!$("modal").open || lastAction !== active) return;
        if (!slot) throw new Error("No free slot fits that duration in this window.");
        return booking({...f,...slot});
      }
      const {conflicts} = await request({...f,action:"check"});
      if ($("modal").open && lastAction === active) showConflicts(conflicts);
    });
}
async function peakOccupancy() {
  modal("Peak occupancy",'<p>Checking all rooms across all 9 weeks…</p>',"",null);
  const panel = $("fields").firstChild;
  try {
    const {summary} = await request({action:"peak"});
    if ($("fields").firstChild !== panel || !$("modal").open) return;
    modal("Peak occupancy",'<p>Busiest time across all rooms and all 9 weeks</p>'+
      '<div class="outcome peak-summary">'+esc(summary)+'</div>',"",null);
  } catch (error) {
    if ($("fields").firstChild === panel) panel.textContent = error.message;
  }
}
function deleteByName() {
  const names = [...new Set(data.events.map(e => e.name))].sort((a,b) => a.localeCompare(b));
  const scope = [["","All rooms"],...data.rooms.map(r => [r,r])];
  const html = select("Reservation name","name",names.map(n => [n,n]),names[0])+
    select("Room","room",scope,room ?? "")+
    '<p>Only exact name matches across all 9 weeks will be included.</p>';
  modal("Delete by name",html,"Preview matches", async f => {
    const active = lastAction;
    const filter = {name:f.name,room:f.room || null};
    const {matches,revision} = await request({...filter,action:"preview-name"});
    if (!$("modal").open || lastAction !== active) return;
    if (!matches.length) throw new Error("No matching reservations in this room.");
    const count = matches.length;
    const label = count+" reservation"+(count===1?"":"s");
    const where = filter.room === null ? "all rooms" : esc(filter.room);
    modal("Delete "+label+"?",'<p>All matches for <b>'+esc(filter.name)+'</b> in '+where+
      ' across all 9 weeks are listed below. This cannot be undone.</p>'+matchList(matches),
      "Delete "+count,() => save({...filter,action:"remove-name",revision},label+" deleted"),true);
    $("cancel").focus();
  });
}
function search() {
  modal("Search reservations",'<input type="search" id="query" aria-label="Search all weeks" placeholder="Name, room or ID"><div id="results"></div>',"",null);
  const update = () => {
    const query = $("query").value.trim().toLowerCase();
    const matches = data.events.filter(e => (e.name+" "+e.room+" #"+e.id).toLowerCase().includes(query)).sort(byTime);
    $("results").replaceChildren(...matches.map(e => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "result";
      b.innerHTML = "<b>"+esc(e.name)+" · "+esc(e.room)+"</b><small>#"+e.id+" · "+description(e)+"</small>";
      b.onclick = () => {week=e.week; room=e.room; render(true,e); details(e)};
      return b;
    }));
    if (!matches.length) $("results").textContent = "No reservations found.";
  };
  $("query").oninput = update;
  update();
}
$("week-view").onclick = () => {agenda=false; render(true)};
$("agenda-view").onclick = () => {agenda=true; render(true)};
$("back").onclick = () => selectWeek(week-1);
$("forward").onclick = () => selectWeek(week+1);
$("new").onclick = () => booking();
$("free").onclick = () => availability(true);
$("check").onclick = () => availability(false);
$("peak").onclick = peakOccupancy;
$("remove-name").onclick = deleteByName;
$("first").onclick = $("room-add").onclick = addRoom;
$("search-open").onclick = search;
$("close").onclick = $("cancel").onclick = () => $("modal").close();
$("open-side").onclick = () => sidebar(true);
$("shade").onclick = $("close-side").onclick = () => sidebar(false);
window.addEventListener("keydown",ev => {if (ev.key==="Escape") sidebar(false)});
window.addEventListener("focus",refresh);
refresh();
