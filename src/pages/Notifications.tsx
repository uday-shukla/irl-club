import {useState} from 'react';
import {Link} from 'react-router-dom';
import {Bell,CheckCheck,ChevronRight} from 'lucide-react';
import {Button,EmptyState} from '../components/design-system';
import {useClub} from '../state';
import {safeNext} from '../lib/auth-intent';

export default function Notifications(){
 const {state,execute}=useClub();const [busy,setBusy]=useState(false),[error,setError]=useState('');const unread=state.notices.filter(n=>!n.read).length;
 async function read(){setBusy(true);setError('');try{await execute({type:'mark-notices'});}catch(e){setError(e instanceof Error?e.message:'Updates could not be marked read. Please retry.');}finally{setBusy(false);}}
 return <div className="page-shell container notifications-page"><div className="page-intro"><div><p className="eyebrow"><Bell size={14}/>FROM THE CLUB</p><h1>A little<br/><em>good news.</em></h1><p>Your plans, requests and the people hosting them.</p></div>{unread>0&&<Button variant="outline" className="club-button" disabled={busy} onClick={()=>void read()}><CheckCheck size={18}/>{busy?'Updating…':'Mark all read'}</Button>}</div>{error&&<p className="form-error" role="alert">{error}</p>}{state.notices.length?<div className="notification-list">{state.notices.map(n=><Link className={'notification-card '+(!n.read?'is-unread':'')} key={n.id} to={safeNext(n.link)}><span className="notification-status" aria-label={n.read?'Read':'Unread'}/><div><time dateTime={n.createdAt}>{new Date(n.createdAt).toLocaleDateString('en-IN',{day:'numeric',month:'short'})}</time><h2>{n.title}</h2><p>{n.body}</p></div><ChevronRight size={18}/></Link>)}</div>:<EmptyState title="Good news takes a little living." description="Updates about your Moments, Circles and connections will find you here." icon="plans"/>}</div>;
}
