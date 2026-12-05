import { Link } from 'react-router-dom'
import { Bell } from 'lucide-react'
import { Empty, Message } from '../../components/ui/feedback'
import { Header } from '../../components/layout/Header'
import { useApi } from '../../hooks/useApi'
import { date } from '../../utils/format'
import type { Event } from '../../types/api'

/** Link delivered claim notifications back to their associated claims. */
export function NotificationsPage() {
  const {data,error} = useApi<Array<{claimId:string;number:string;event:Event}>>('/notifications')
  return <><Header title="Notifications" subtitle="Recent claim assignments, decisions and requests."/><Message>{error}</Message><section className="card"><ul className="stack-list">{data?.map(item => <li key={item.event._id}><Bell size={18}/><Link to={'/claims/'+item.claimId}>{item.event.kind} · {item.number}<small>{item.event.detail}</small></Link><time>{date(item.event.at)}</time></li>)}</ul>{!data?.length && <Empty>{data ? 'No notifications yet.' : 'Loading notifications…'}</Empty>}</section></>
}
