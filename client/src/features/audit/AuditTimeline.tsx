import type { Event } from '../../types/api'
import { date } from '../../utils/format'

/** Display the claim’s most recent audit events first. */
export function AuditTimeline({ events }: { events: Event[] }) {
  return <section className="card"><h2>Activity</h2><ol className="timeline">{[...events].reverse().map(event => <li key={event._id}><strong>{event.kind}</strong><small>{date(event.at)} · {event.actor}</small><p>{event.detail}</p></li>)}</ol></section>
}
