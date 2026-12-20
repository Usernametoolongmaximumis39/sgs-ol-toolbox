const TURN_BORDER = 1;

export function seatCycle(seats) {
  return [...seats].sort((a, b) => (a.showSeat ?? a.id) - (b.showSeat ?? b.id) || a.id - b.id);
}

export function rotateSeatCycle(cycle, firstId) {
  const first = Math.max(0, cycle.findIndex(seat => seat.id === firstId));
  return [...cycle.slice(first), ...cycle.slice(0, first)];
}

export function seatDisplayNumbers(seats, fallbackFirstId) {
  const firstId = seats.find(seat => seat.role === 1)?.id ?? fallbackFirstId;
  return rotateSeatCycle(seatCycle(seats), firstId).map(seat => seat.id);
}

// A new round can clear all generals before the next roster arrives.
// Classic's poker seat tries to read the skills of a nonexistent card for ID 0.
export function updateSeatGeneral(ui, id) {
  const model = ui.Seat;
  if (id > 0) model.DrawGeneralCard(id, false, false);
  else model.clearGeneral?.();
  ui.General_CardChanged(null);
}

export function updateSeatDisplay(ui, seat, number) {
  const model = ui.Seat;
  const showIndex = seat.showSeat ?? seat.id;
  const reordered = model.ShowIndex !== showIndex;
  model.ShowIndex = showIndex;
  if (reordered || model.FixedViewId !== number) {
    model.FixedViewId = number;
    ui.otherTopManager?.SetSeatIndex?.(number);
  }
  return reordered;
}

export function attachSeatPresentation(scope, container, seats) {
  let farmerLayout = false;
  let usedCustomLayout = false;
  let lastNext, lastWidth, lastHeight;
  scope.add(() => {
    for (const seat of seats) if (!seat.destroyed) seat.bottomManager?.updateStateUI?.(0);
    if (usedCustomLayout && !container.destroyed) container.LayoutSeats();
  });

  return (state, slotOrder) => {
    const [next, prev] = rotateSeatCycle(seatCycle(state.seats), slotOrder[0]).slice(1);
    const nextSeat = seats[slotOrder.indexOf(next?.id)];
    const prevSeat = seats[slotOrder.indexOf(prev?.id)];
    const own = seats[0];
    const landlord = seats.slice(1).find(seat => seat.Seat.Figure === 1);
    const teammate = seats.slice(1).find(seat => seat.Seat.Figure === 3);
    if (own.Seat.Figure === 3 && landlord && teammate) {
      const onRight = teammate === nextSeat;
      landlord.DisplayLocation = 'Top';
      landlord.SideIconLocation = 'Left';
      landlord.seatPosEnum = 3;
      landlord.pos((container.width - landlord.ScaledWidth) / 2, container.paddingTop + 10);
      teammate.DisplayLocation = onRight ? 'Right' : 'Left';
      teammate.SideIconLocation = onRight ? 'Left' : 'Right';
      teammate.seatPosEnum = onRight ? 5 : 1;
      const sideRoom = container.height - own.selfHeight - teammate.ScaledHeight - container.paddingTop - container.paddingBottom;
      const x = onRight ? container.width - teammate.ScaledWidth - container.paddingRight - 5 : container.paddingLeft;
      teammate.pos(x, Math.max(0, sideRoom / 2) + container.paddingTop + container.leftRightTop);
      farmerLayout = usedCustomLayout = true;
    } else if (nextSeat && prevSeat) {
      const needsLayout = farmerLayout || nextSeat !== lastNext || container.width !== lastWidth || container.height !== lastHeight
        || nextSeat.x <= prevSeat.x || nextSeat.DisplayLocation !== 'Top' || prevSeat.DisplayLocation !== 'Top';
      if (needsLayout) {
        const order = container.seatUIs.slice();
        usedCustomLayout ||= order[1] !== nextSeat;
        // Native layout uses the order of seatUIs. Keep the protocol/UI mapping
        // stable for everything that reads it outside LayoutSeats.
        try {
          container.seatUIs.splice(0, order.length, own, nextSeat, prevSeat);
          container.LayoutSeats();
        } finally {
          container.seatUIs.splice(0, container.seatUIs.length, ...order);
        }
        nextSeat.DisplayLocation = prevSeat.DisplayLocation = 'Top';
        nextSeat.SideIconLocation = prevSeat.SideIconLocation = 'Left';
        nextSeat.seatPosEnum = 2;
        prevSeat.seatPosEnum = 4;
        if (nextSeat.x < prevSeat.x) {
          const { x, y } = nextSeat;
          nextSeat.pos(prevSeat.x, prevSeat.y);
          prevSeat.pos(x, y);
          usedCustomLayout = true;
        }
      }
      farmerLayout = false;
    }
    lastNext = nextSeat;
    lastWidth = container.width;
    lastHeight = container.height;

    let active;
    if (!state.ended && state.phase === 103 && state.bidding?.decision === null) active = state.bidding.seat;
    if (!state.ended && (state.phase === 201 || state.phase === 202)) active = state.active;
    seats.forEach((seat, index) => {
      const bottom = seat.bottomManager;
      const on = slotOrder[index] === active;
      if (on && !bottom?.stateTex?.visible) bottom?.updateStateUI?.(0);
      bottom?.updateStateUI?.(on ? TURN_BORDER : 0);
    });
  };
}
