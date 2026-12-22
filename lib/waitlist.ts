import sql from "./database";

export interface PromotedBooking {
  booking_id: string;
  user_id: string;
  user_email: string;
  user_name: string;
}

/**
 * Promote waitlisted bookings for a class into any free confirmed seats,
 * in FIFO order (by booking_date), until the class is full or the waitlist
 * is empty.
 *
 * Performs exactly the side effects the waitlist promotion in
 * pages/api/cancel-booking.ts has always done, per promotion:
 *   - bookings.status -> 'confirmed'
 *   - users.weightlifting_classes_booked + 1
 *   - classes.current_participants + 1
 *
 * Call this after ANY operation that frees a confirmed seat (member
 * cancellation, admin removal, direct status change) so nobody is left
 * stranded on the waitlist while a seat sits open. There is no database
 * trigger maintaining classes.current_participants — this API code is the
 * only keeper of that counter.
 */
export async function promoteWaitlist(
  classId: string
): Promise<PromotedBooking[]> {
  const promoted: PromotedBooking[] = [];

  // Each promotion fills one seat; loop until the class is full
  // or the waitlist is empty.
  for (;;) {
    const classResult = await sql`
      SELECT max_participants, current_participants
      FROM classes
      WHERE id = ${classId}
    `;

    if (classResult.length === 0) break;

    const { max_participants, current_participants } = classResult[0];
    if (current_participants >= max_participants) break;

    // Get the first person on the waitlist (ordered by booking_date for FIFO)
    const waitlistResult = await sql`
      SELECT
        b.id as booking_id,
        b.user_id,
        u.email,
        u.first_name,
        u.last_name
      FROM bookings b
      JOIN users u ON b.user_id = u.id
      WHERE b.class_id = ${classId}
        AND b.status = 'waitlist'
      ORDER BY b.booking_date ASC
      LIMIT 1
    `;

    if (waitlistResult.length === 0) break;

    const waitlistBooking = waitlistResult[0];

    // Promote from waitlist to confirmed
    await sql`
      UPDATE bookings
      SET
        status = 'confirmed',
        updated_at = NOW()
      WHERE id = ${waitlistBooking.booking_id} AND status = 'waitlist'
    `;

    // Increment their booked sessions counter
    await sql`
      UPDATE users
      SET
        weightlifting_classes_booked = COALESCE(weightlifting_classes_booked, 0) + 1,
        updated_at = NOW()
      WHERE id = ${waitlistBooking.user_id}
    `;

    // Update class participant count up by 1
    await sql`
      UPDATE classes
      SET
        current_participants = current_participants + 1,
        updated_at = NOW()
      WHERE id = ${classId}
    `;

    promoted.push({
      booking_id: waitlistBooking.booking_id,
      user_id: waitlistBooking.user_id,
      user_email: waitlistBooking.email,
      user_name: `${waitlistBooking.first_name || ""} ${
        waitlistBooking.last_name || ""
      }`.trim(),
    });

    console.log("Promoted user from waitlist:", promoted[promoted.length - 1]);
  }

  return promoted;
}
