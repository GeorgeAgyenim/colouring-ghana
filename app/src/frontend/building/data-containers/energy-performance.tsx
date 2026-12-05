import React from 'react';
import { dataFields } from '../../config/data-fields-config';
import SelectDataEntry from '../data-components/select-data-entry';
import Verification from '../data-components/verification';
import { LogicalDataEntry } from '../data-components/logical-data-entry/logical-data-entry';
import { DataEntryGroup } from '../data-components/data-entry-group';
import { MultiDataEntry } from '../data-components/multi-data-entry/multi-data-entry';
import withCopyEdit from '../data-container';
import { CategoryViewProps } from './category-view-props';
import { useSubCategory } from '../../hooks/use-sub-category';
import InfoBox from '../../components/info-box';

/**
* Energy performance & systems view/edit section
*/
const EnergyPerformanceView: React.FunctionComponent<CategoryViewProps> = (props) => {
    const subcat = useSubCategory();

    return (
        <form>
            <DataEntryGroup name="Energy Systems" collapsed={subcat==null || subcat!="7"}>
                <InfoBox type='info'>
                    This section is under development.
                    Please let us know your suggestions on the <a href="https://github.com/colouring-cities/colouring-core/discussions">discussion forum</a>! (external link - save your edits first)
                </InfoBox>
                <DataEntryGroup name="Solar Panels" collapsed={subcat==null || subcat!="4"}>
                    <LogicalDataEntry
                        title={dataFields.energy_solar.title}
                        slug="energy_solar"
                        value={props.building.energy_solar}
                        mode={props.mode}
                        copy={props.copy}
                        onChange={props.onChange}
                        tooltip={dataFields.energy_solar.tooltip}
                    />
                    <Verification
                        slug="energy_solar"
                        allow_verify={props.user !== undefined && props.building.energy_solar !== null && !props.edited}
                        onVerify={props.onVerify}
                        user_verified={props.user_verified.hasOwnProperty("energy_solar")}
                        user_verified_as={props.user_verified.energy_solar}
                        verified_count={props.building.verified.energy_solar}
                        />
                    {props.building.energy_solar == null ? <></> :
                        <>
                            <SelectDataEntry
                                title={dataFields.energy_solar_source_type.title}
                                slug="energy_solar_source_type"
                                value={props.building.energy_solar_source_type}
                                mode={props.mode}
                                copy={props.copy}
                                onChange={props.onChange}
                                tooltip={dataFields.energy_solar_source_type.tooltip}
                                options={dataFields.energy_solar_source_type.items}
                                placeholder={dataFields.energy_solar_source_type.example}
                            />
                            {(props.building.energy_solar_source_type == dataFields.energy_solar_source_type.items[0] ||
                                props.building.energy_solar_source_type == dataFields.energy_solar_source_type.items[1] ||
                                props.building.energy_solar_source_type == null) ? <></> :
                                <>
                                    <MultiDataEntry
                                        title={dataFields.energy_solar_source_links.title}
                                        slug="energy_solar_source_links"
                                        value={props.building.energy_solar_source_links}
                                        mode={props.mode}
                                        copy={props.copy}
                                        onChange={props.onChange}
                                        tooltip={dataFields.energy_solar_source_links.tooltip}
                                        placeholder="https://..."
                                        editableEntries={true}
                                        isUrl={true}
                                    />
                                </>
                            }
                        </>
                    }
                </DataEntryGroup>
            </DataEntryGroup>
        </form>
    );
};
const EnergyPerformanceContainer = withCopyEdit(EnergyPerformanceView);

export default EnergyPerformanceContainer;
