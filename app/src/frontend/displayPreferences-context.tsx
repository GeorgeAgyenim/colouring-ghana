import React, { createContext, useCallback, useContext, useState } from 'react';

import { LayerEnablementState, MapTheme } from './config/map-config';

type FormSwitch = (e: React.FormEvent<HTMLFormElement>) => void;

interface DisplayPreferencesContextState {
    showOverlayList: FormSwitch;
    hideOverlayList: FormSwitch;

    region: LayerEnablementState;
    regionSwitch: FormSwitch;

    district: LayerEnablementState;
    districtSwitch: FormSwitch;

    town: LayerEnablementState;
    townSwitch: FormSwitch;

    flood: LayerEnablementState;
    floodSwitch: FormSwitch;

    historicData: LayerEnablementState;
    historicDataSwitch: FormSwitch;
    historicDataSwitchOnClick: React.MouseEventHandler<HTMLButtonElement>;

    historicMap: LayerEnablementState;
    historicMapSwitch: FormSwitch;
    historicMapSwitchOnClick: React.MouseEventHandler<HTMLButtonElement>;

    editableBuildings: LayerEnablementState;
    editableBuildingsSwitch: FormSwitch;
    editableBuildingsSwitchOnClick: React.MouseEventHandler<HTMLButtonElement>;

    darkLightTheme: MapTheme;
    darkLightThemeSwitch: FormSwitch;
    darkLightThemeSwitchOnClick: React.MouseEventHandler<HTMLButtonElement>;

    showLayerSelection: LayerEnablementState;
    showLayerSelectionSwitch: FormSwitch;
    showLayerSelectionSwitchOnClick: React.MouseEventHandler<HTMLButtonElement>;
}

const stub = (): never => {
    throw new Error('DisplayPreferencesProvider not set up');
};

export const DisplayPreferencesContext = createContext<DisplayPreferencesContextState>({
    showOverlayList: stub,
    hideOverlayList: stub,

    region: undefined,
    regionSwitch: stub,

    district: undefined,
    districtSwitch: stub,

    town: undefined,
    townSwitch: stub,

    flood: undefined,
    floodSwitch: stub,

    historicData: undefined,
    historicDataSwitch: stub,
    historicDataSwitchOnClick: undefined,

    historicMap: undefined,
    historicMapSwitch: stub,
    historicMapSwitchOnClick: undefined,

    editableBuildings: undefined,
    editableBuildingsSwitch: stub,
    editableBuildingsSwitchOnClick: undefined,

    darkLightTheme: undefined,
    darkLightThemeSwitch: stub,
    darkLightThemeSwitchOnClick: undefined,

    showLayerSelection: undefined,
    showLayerSelectionSwitch: stub,
    showLayerSelectionSwitchOnClick: undefined,
});

function flip(state: LayerEnablementState): LayerEnablementState {
    return state === 'enabled' ? 'disabled' : 'enabled';
}

export const DisplayPreferencesProvider: React.FC = ({children}) => {
    const [region, setRegion] = useState<LayerEnablementState>('disabled');
    const [district, setDistrict] = useState<LayerEnablementState>('disabled');
    const [town, setTown] = useState<LayerEnablementState>('disabled');
    const [flood, setFlood] = useState<LayerEnablementState>('disabled');
    const [historicData, setHistoricData] = useState<LayerEnablementState>('disabled');
    const [historicMap, setHistoricMap] = useState<LayerEnablementState>('disabled');
    const [editableBuildings, setEditableBuildings] = useState<LayerEnablementState>('enabled');
    const [darkLightTheme, setDarkLightTheme] = useState<MapTheme>('night');
    const [showLayerSelection, setShowLayerSelection] = useState<LayerEnablementState>('disabled');

    const showOverlayList = useCallback(
        () => {
            setShowLayerSelection('enabled');
        },
        []
    );

    const hideOverlayList = useCallback(
        () => {
            setShowLayerSelection('disabled');
        },
        []
    );

    const regionSwitch = useCallback(
        (e) => {
            e.preventDefault();
            setRegion(flip(region));
        },
        [region],
    );

    const districtSwitch = useCallback(
        (e) => {
            e.preventDefault();
            setDistrict(flip(district));
        },
        [district],
    );

    // The towns' boundary layer (map/layers/admin-boundary-layer.tsx), off at first like the other boundaries;
    // its switch is shown only when the city has a town file (ADR-0040).
    const townSwitch = useCallback(
        (e) => {
            e.preventDefault();
            setTown(flip(town));
        },
        [town],
    );

    // The flood zones map layer (map/layers/flood-boundary-layer.tsx), off at first like the boundaries.
    const floodSwitch = useCallback(
        (e) => {
            e.preventDefault();
            setFlood(flip(flood));
        },
        [flood],
    );

    // Historic data and historic map are mutually exclusive overlays.
    const flipHistoricData = (e) => {
        e.preventDefault();
        setHistoricData(flip(historicData));
    };
    const flipHistoricMap = (e) => {
        e.preventDefault();
        setHistoricMap(flip(historicMap));
    };

    const historicDataSwitch = useCallback(
        (e) => {
            if (historicMap === 'enabled') {
                flipHistoricMap(e);
            }
            flipHistoricData(e);
        },
        [historicData, historicMap],
    );
    const historicDataSwitchOnClick = flipHistoricData;

    const historicMapSwitch = useCallback(
        (e) => {
            if (historicData === 'enabled') {
                flipHistoricData(e);
            }
            flipHistoricMap(e);
        },
        [historicMap, historicData],
    );
    const historicMapSwitchOnClick = flipHistoricMap;

    const flipEditableBuildings = (e) => {
        e.preventDefault();
        setEditableBuildings(flip(editableBuildings));
    };
    const editableBuildingsSwitch = useCallback(flipEditableBuildings, [editableBuildings]);
    const editableBuildingsSwitchOnClick = flipEditableBuildings;

    const flipDarkLightTheme = (e) => {
        e.preventDefault();
        setDarkLightTheme(darkLightTheme === 'light' ? 'night' : 'light');
    };
    const darkLightThemeSwitch = useCallback(flipDarkLightTheme, [darkLightTheme]);
    const darkLightThemeSwitchOnClick = flipDarkLightTheme;

    const flipShowLayerSelection = (e) => {
        e.preventDefault();
        setShowLayerSelection(flip(showLayerSelection));
    };
    const showLayerSelectionSwitch = useCallback(flipShowLayerSelection, [showLayerSelection]);
    const showLayerSelectionSwitchOnClick = flipShowLayerSelection;

    return (
        <DisplayPreferencesContext.Provider value={{
            showOverlayList,
            hideOverlayList,

            region,
            regionSwitch,

            district,
            districtSwitch,

            town,
            townSwitch,

            flood,
            floodSwitch,

            historicData,
            historicDataSwitch,
            historicDataSwitchOnClick,

            historicMap,
            historicMapSwitch,
            historicMapSwitchOnClick,

            editableBuildings,
            editableBuildingsSwitch,
            editableBuildingsSwitchOnClick,

            darkLightTheme,
            darkLightThemeSwitch,
            darkLightThemeSwitchOnClick,

            showLayerSelection,
            showLayerSelectionSwitch,
            showLayerSelectionSwitchOnClick
        }}>
            {children}
        </DisplayPreferencesContext.Provider>
    );
};

export const useDisplayPreferences = (): DisplayPreferencesContextState => {
    return useContext(DisplayPreferencesContext);
};
