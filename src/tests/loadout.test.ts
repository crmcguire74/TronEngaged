import { expect, test } from 'vitest';
import type { App } from '../app/app';
import { loadoutScreen } from '../app/screens';
import { defaultSave, migrate } from '../persistence/store';
import { COSMETICS } from '../progression/rewards';
import { buildRaceConfig } from '../progression/build';
import { RACE_TIERS } from '../progression/tiers/cycles';
import { RaceSim, VEHICLES } from '../games/cycles/race';
import { Menu } from '../ui/menu';

test('switching cycles refreshes all three race stats on the current menu',()=>{
  const data=defaultSave(), menu=new Menu();
  const app={store:{data},applySettings(){}} as App;
  menu.open(()=>loadoutScreen(app));
  const stats=()=>menu.all.slice(4,7).map(item=>item.kind==='row' && item.value);
  expect(stats()).toEqual(['216 km/h','28 m/s²','1.05']);
  menu.activate(1,1);
  expect(data.settings.cycle).toBe('azure');
  expect(stats()).toEqual(['223 km/h','26 m/s²','1.00']);
  menu.activate(1,-1);
  expect(data.settings.cycle).toBe('blade');
});

test('every selectable cycle has its own profile used by the race simulator',()=>{
  for(const c of COSMETICS.filter(c=>c.kind==='cycle')){
    const key=c.id.split(':')[1];
    expect(VEHICLES[key]).toBeDefined();
    const race=new RaceSim(buildRaceConfig(RACE_TIERS[0],'standard',key));
    expect(race.player.veh).toMatchObject(VEHICLES[key]);
  }
});

test('new and existing saves can select the standard disc',()=>{
  expect(defaultSave().unlocks).toContain('disc:azure');
  expect(migrate({version:2,unlocks:['disc:identity']}).unlocks).toEqual(expect.arrayContaining(['disc:azure','disc:identity']));
});
