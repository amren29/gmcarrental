// Pickup times are stored as local ISO minutes in Sabah (UTC+8).
// Recheck against the database clock at the write, including exactly 24 hours.
export const cancellationCutoff = "strftime('%Y-%m-%dT%H:%M', 'now', '+8 hours', '+24 hours')";
