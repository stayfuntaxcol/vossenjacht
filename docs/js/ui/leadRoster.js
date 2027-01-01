// Only public participation state; never interpret an undecided DASH as an exit.
export function groupLeadRoster(players=[]) {
  const groups={active:[],dashed:[],caught:[]};
  for(const p of players) {
    if(p.caught===true) groups.caught.push(p);
    else if(p.dashed===true) groups.dashed.push(p);
    else if(p.inYard===false) groups.caught.push(p);
    else groups.active.push(p);
  }
  return groups;
}
export function createLeadGroupHeading(doc,title,count,status) {
  const h=doc.createElement('h3');
  h.className='lead-roster-heading lead-roster-'+status;
  h.textContent=title+' ('+count+')';
  return h;
}
export function appendLeadExitGroup(doc,container,title,status,players) {
  if(!players.length)return;
  const section=doc.createElement('section');
  section.className='lead-exit-group lead-exit-'+status;
  section.appendChild(createLeadGroupHeading(doc,title,players.length,status));
  const list=doc.createElement('ul');list.className='lead-exit-list';
  for(const p of players){const li=doc.createElement('li');li.textContent=p.name||'Vos';list.appendChild(li);}
  section.appendChild(list);container.appendChild(section);
}
