import type { ProfileMenu, RetrievalProfile } from './contract'
import { titleOf } from './profiles'
import './profiles.css'

const detail = {
  sample: 'Smaller set for the first exercises',
  corpus: 'Larger set for retrieval studies',
}

export function ProfilePicker({ menu, selected, choose, locked, retry }: {
  menu: ProfileMenu; selected?: RetrievalProfile; choose: (id: RetrievalProfile) => void
  locked: boolean; retry: () => void
}) {
  const ready = menu.can_start && !menu.active
  const limited = menu.options.some(o => !o.available)
  return <>
    <fieldset className="rg-profiles" disabled={locked || !ready}>
      <legend>Reading set</legend>
      <div>
        {menu.options.map(option => <label key={option.id} data-selected={selected === option.id && option.available}>
          <input type="radio" name="reading-set" value={option.id} checked={selected === option.id}
            disabled={!option.available} onChange={() => choose(option.id)} />
          <span><strong>{titleOf(option.id)}</strong>
            <small>{option.available ? detail[option.id] : 'Currently unavailable'}</small>
          </span>
        </label>)}
      </div>
    </fieldset>
    <p className="rg-caption">
      Both sets use saved files from this assignment. Checks run offline, so the set you pick does not change your score.
    </p>
    {(!ready || limited) && <p role="status" className="rg-caption">
      {!ready && (menu.active ? 'Another seat is active. ' : 'The next seat is not ready. ')}
      <button className="rg-action-link" disabled={locked} onClick={retry}>Refresh availability</button>
    </p>}
  </>
}
