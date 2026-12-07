import React from 'react';

import './map-button.css';
import { LayerEnablementState } from '../config/map-config';
import { useDisplayPreferences } from '../displayPreferences-context';

interface BoundarySwitcherProps {
    name: string;
    state: LayerEnablementState;
    onSwitch: (e: React.FormEvent<HTMLFormElement>) => void;
}

const BoundarySwitcher: React.FC<BoundarySwitcherProps> = ({ name, state, onSwitch }) => {
    const { darkLightTheme } = useDisplayPreferences();
    return (
        <form className={`map-button ${state}-state ${darkLightTheme}`} onSubmit={onSwitch}>
            <button className="btn btn-outline btn-outline-dark" type="submit">
                {(state === 'enabled') ? `${name} on` : `${name} off`}
            </button>
        </form>
    );
};

export const RegionSwitcher: React.FC = () => {
    const { region, regionSwitch } = useDisplayPreferences();
    return <BoundarySwitcher name="Regions" state={region} onSwitch={regionSwitch} />;
};

export const DistrictSwitcher: React.FC = () => {
    const { district, districtSwitch } = useDisplayPreferences();
    return <BoundarySwitcher name="Districts" state={district} onSwitch={districtSwitch} />;
};

/** The Towns layer's switch; map.tsx shows it only when the city has a town file (ADR-0040). */
export const TownSwitcher: React.FC = () => {
    const { town, townSwitch } = useDisplayPreferences();
    return <BoundarySwitcher name="Towns" state={town} onSwitch={townSwitch} />;
};

/** The flood zones map layer's switch (map/layers/flood-boundary-layer.tsx), on every page. */
export const FloodSwitcher: React.FC = () => {
    const { flood, floodSwitch } = useDisplayPreferences();
    return <BoundarySwitcher name="Flood zones" state={flood} onSwitch={floodSwitch} />;
};
