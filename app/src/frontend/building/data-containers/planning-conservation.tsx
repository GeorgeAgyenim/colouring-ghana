import React, { Fragment } from 'react';

import '../../map/map-button.css';
import { buildingUserFields, dataFields } from '../../config/data-fields-config';
import { MultiDataEntry } from '../data-components/multi-data-entry/multi-data-entry';
import { DataEntryGroup } from '../data-components/data-entry-group';
import { Link } from 'react-router-dom';
import { Category } from '../../config/categories-config';
import NumericDataEntry from '../data-components/numeric-data-entry';
import SelectDataEntry from '../data-components/select-data-entry';
import Verification from '../data-components/verification';
import withCopyEdit from '../data-container';
import DataEntry from '../data-components/data-entry';
import InfoBox from '../../components/info-box';

import { CategoryViewProps } from './category-view-props';
import { useSubCategory } from '../../hooks/use-sub-category';
import { LogicalDataEntry } from '../data-components/logical-data-entry/logical-data-entry';
import PlanningDataOfficialDataEntry from '../data-components/planning-data-entry';
import UserOpinionEntry from '../data-components/user-opinion-data-entry';
import NumericDataEntryWithFormattedLink from '../data-components/numeric-data-entry-with-formatted-link';
import { MultiSelectDataEntry } from '../data-components/multi-select-data-entry';
import TextboxDataEntry from '../data-components/textbox-data-entry';
import { CCConfig } from '../../../cc-config';

const config: CCConfig = require('../../../cc-config.json');

const currentTimestamp = new Date().valueOf();
const milisecondsInYear = 1000 * 60 * 60 * 24 * 365;

// there is already "parseDate" in helpers
// but it is using timestamp as input, while this one
// uses lower accuracy (as actual data is using the same accuracy)
function parseDateSpecifiedWithDailyAccuracy(isoUtcDate: string): Date {
    const [year, month, day] = isoUtcDate.match(/^(\d{4})-(\d\d)-(\d\d)$/)
        .splice(1)
        .map(x => parseInt(x, 10));
    return new Date(Date.UTC(year, month-1, day));
}

function isArchived(item) {
    const decisionDate = item.decision_date;
    if(decisionDate != null) {
        if ((currentTimestamp - parseDateSpecifiedWithDailyAccuracy(decisionDate).valueOf()) > milisecondsInYear) {
            return true;
        }
    }
    if(item.registered_with_local_authority_date != null) {
        if ((currentTimestamp - parseDateSpecifiedWithDailyAccuracy(item.registered_with_local_authority_date).valueOf()) > milisecondsInYear) {
            return true;
        }
    }
    return false;
}

/**
* Planning & Conservation view/edit section
*/
const PlanningConservationView: React.FunctionComponent<CategoryViewProps> = (props) => {
    const subcat = useSubCategory();
    
    const switchToExpectedApplicationMapStyle = (e) => {
        e.preventDefault();
        props.onMapColourScale('community_expected_planning_application_total')
    }
    const switchToBuildingProtectionMapStyle = (e) => {
        e.preventDefault();
        props.onMapColourScale('planning_combined')
    }
    const switchToBuildingProtectionWorldHeritageMapStyle = (e) => {
        e.preventDefault();
        props.onMapColourScale('planning_world_heritage_buildings')
    }
    const switchToAllPlanningApplicationsMapStyle = (e) => {
        e.preventDefault();
        props.onMapColourScale('planning_applications_status_all')
    }
    const switchToLastTwelveMonthsMapStyle = (e) => {
        e.preventDefault();
        props.onMapColourScale('planning_applications_status_recent')
    }
    const switchToLastThirtyDaysMapStyle = (e) => {
        e.preventDefault();
        props.onMapColourScale('planning_applications_status_very_recent')
    }
    const switchToLocalSignificanceMapStyle = (e) => {
        e.preventDefault();
        props.onMapColourScale('community_local_significance_total')
    }

    const communityLinkUrl = `/${props.mode}/${Category.Community}/${props.building.building_id}`;
    const currentYear = new Date().getFullYear();

    return (
         <Fragment>
            <DataEntryGroup name="Planning" collapsed={subcat==null || (subcat!="1" && subcat!="2" && subcat!="3")}>
                <DataEntryGroup name="Current Planning Applications" collapsed={subcat==null || (subcat!="1" && subcat!="2" && subcat!="3")}>
                    <DataEntryGroup name="Official Data" collapsed={subcat==null || subcat!="1"}>
                        <InfoBox>
                            This section provides data on active applications. We define these as applications with any activity in the last year.
                            <br />
                            To comment on an application follow the application link if provided, or contact the Physical Planning Department of the district assembly for the area.
                        </InfoBox>
                        {props.mapColourScale != "planning_applications_status_all" ?
                            <button type="button" className={`map-switcher-inline disabled-state btn btn-outline btn-outline-dark key-button sub-subcategory-button`} onClick={switchToAllPlanningApplicationsMapStyle}>
                                {'Click to view official planning application data'}
                            </button>
                            :
                            <></>
                        }
                        {props.building.planning_data ?
                            <PlanningDataOfficialDataEntry  
                                shownData={props.building.planning_data.filter(item => isArchived(item) == false)}
                                messageOnMissingData={
                                    props.building.planning_data.length > 0 ?
                                        "Only past application data is currently available for this site"
                                        :
                                        "No planning data are currently available for this building from the Physical Planning Department."
                                }
                            />
                        : <></>
                        }
                    </DataEntryGroup>
                    <DataEntryGroup name="Year of Completion" collapsed={subcat==null || subcat!="2"}>
                        <LogicalDataEntry
                            slug='planning_crowdsourced_site_completion_status'
                            title={dataFields.planning_crowdsourced_site_completion_status.title}
                            tooltip={dataFields.planning_crowdsourced_site_completion_status.tooltip}
                            value={props.building.planning_crowdsourced_site_completion_status}
                            copy={props.copy}
                            onChange={props.onChange}
                            mode={props.mode}
                        />
                        <Verification
                            slug="planning_crowdsourced_site_completion_status"
                            allow_verify={props.user !== undefined && props.building.planning_crowdsourced_site_completion_status !== null && !props.edited}
                            onVerify={props.onVerify}
                            user_verified={props.user_verified.hasOwnProperty("planning_crowdsourced_site_completion_status")}
                            user_verified_as={props.user_verified.planning_crowdsourced_site_completion_status}
                            verified_count={props.building.verified.planning_crowdsourced_site_completion_status}
                        />
                        {props.building.planning_crowdsourced_site_completion_status == null ? <></> :
                            <>
                                <NumericDataEntry
                                    title={dataFields.planning_crowdsourced_site_completion_year.title}
                                    slug="planning_crowdsourced_site_completion_year"
                                    value={props.building.planning_crowdsourced_site_completion_year}
                                    mode={props.mode}
                                    copy={props.copy}
                                    onChange={props.onChange}
                                    step={1}
                                    min={1}
                                    max={currentYear}
                                    tooltip={dataFields.planning_crowdsourced_site_completion_year.tooltip}
                                    />
                                <Verification
                                    slug="planning_crowdsourced_site_completion_year"
                                    allow_verify={props.user !== undefined && props.building.planning_crowdsourced_site_completion_year !== null && !props.edited}
                                    onVerify={props.onVerify}
                                    user_verified={props.user_verified.hasOwnProperty("planning_crowdsourced_site_completion_year")}
                                    user_verified_as={props.user_verified.planning_crowdsourced_site_completion_year}
                                    verified_count={props.building.verified.planning_crowdsourced_site_completion_year}
                                    />
                                <SelectDataEntry
                                    title={dataFields.planning_crowdsourced_site_completion_source_type.title}
                                    slug="planning_crowdsourced_site_completion_source_type"
                                    value={props.building.planning_crowdsourced_site_completion_source_type}
                                    mode={props.mode}
                                    copy={props.copy}
                                    onChange={props.onChange}
                                    tooltip={dataFields.planning_crowdsourced_site_completion_source_type.tooltip}
                                    options={dataFields.planning_crowdsourced_site_completion_source_type.items}
                                    placeholder={dataFields.planning_crowdsourced_site_completion_source_type.example}
                                />
                                {(props.building.planning_crowdsourced_site_completion_source_type == dataFields.planning_crowdsourced_site_completion_source_type.items[0] ||
                                    props.building.planning_crowdsourced_site_completion_source_type == dataFields.planning_crowdsourced_site_completion_source_type.items[1] ||
                                    props.building.planning_crowdsourced_site_completion_source_type == null) ? <></> :
                                    <>
                                        <MultiDataEntry
                                            title={dataFields.planning_crowdsourced_site_completion_source_links.title}
                                            slug="planning_crowdsourced_site_completion_source_links"
                                            value={props.building.planning_crowdsourced_site_completion_source_links}
                                            mode={props.mode}
                                            copy={props.copy}
                                            onChange={props.onChange}
                                            tooltip={dataFields.planning_crowdsourced_site_completion_source_links.tooltip}
                                            placeholder="https://..."
                                            editableEntries={true}
                                            isUrl={true}
                                        />
                                    </>
                                }
                            </>
                        }   
                    </DataEntryGroup>
                    <DataEntryGroup name="Incomplete/Missing Data" collapsed={subcat==null || subcat!="3"}>
                        <LogicalDataEntry
                            slug='planning_missing_data'
                            title={dataFields.planning_missing_data.title}
                            tooltip={dataFields.planning_missing_data.tooltip}
                            value={props.building.planning_missing_data}
                            copy={props.copy}
                            onChange={props.onChange}
                            mode={props.mode}
                        />
                        <Verification
                            slug="planning_missing_data"
                            allow_verify={props.user !== undefined && props.building.planning_missing_data !== null && !props.edited}
                            onVerify={props.onVerify}
                            user_verified={props.user_verified.hasOwnProperty("planning_missing_data")}
                            user_verified_as={props.user_verified.planning_missing_data}
                            verified_count={props.building.verified.planning_missing_data}
                        />
                        {props.building.planning_missing_data == null ? <></> :
                            <>
                                <MultiDataEntry
                                    title={dataFields.planning_missing_data_links.title}
                                    slug="planning_missing_data_links"
                                    value={props.building.planning_missing_data_links}
                                    mode={props.mode}
                                    copy={props.copy}
                                    onChange={props.onChange}
                                    tooltip={dataFields.planning_missing_data_links.tooltip}
                                    placeholder="https://..."
                                    editableEntries={true}
                                    isUrl={true}
                                />
                            </>
                        }
                        <InfoBox>
                            If you feel there are incorrect or missing data relating to this building, please contact the
                            Physical Planning Department of the district assembly for the area.
                        </InfoBox>
                    </DataEntryGroup>
                </DataEntryGroup>
                <DataEntryGroup name="Past Applications" collapsed={subcat==null || subcat!="4"}>
                    <InfoBox>
                        This section provides data on past applications where available from the Physical Planning Department, including those with no decision in over a year
                    </InfoBox>
                    {props.mapColourScale != "planning_applications_status_recent" ?
                        <button type="button" className={`map-switcher-inline disabled-state btn btn-outline btn-outline-dark key-button no-left-margin`} onClick={switchToLastTwelveMonthsMapStyle}>
                            {'Click to view planning applications from the last 12 months'}
                        </button>
                        :
                        <></>
                    }
                    {props.mapColourScale != "planning_applications_status_very_recent" ?
                        <button type="button" className={`map-switcher-inline disabled-state btn btn-outline btn-outline-dark key-button no-left-margin`} onClick={switchToLastThirtyDaysMapStyle}>
                            {'Click to view planning applications from the last 30 days'}
                        </button>
                        :
                        <></>
                    }
                    {props.building.planning_data ?
                        <PlanningDataOfficialDataEntry  
                            shownData={props.building.planning_data.filter(item => isArchived(item))}
                            messageOnMissingData={
                                props.building.planning_data.length > 0 ?
                                    "Only current application data is currently available for this site"
                                    :
                                    "No planning data are currently available for this building from the Physical Planning Department."
                            }
                        />
                    : <></>
                    }
                </DataEntryGroup>
                <DataEntryGroup name="Possible Future Applications/Demolitions" collapsed={subcat==null || subcat!="5"}>
                    <InfoBox type='info'>Click and colour buildings here if you think they may be subject to a future planning application involving demolition. To add your opinion on how well this building works, please also visit the <Link to={communityLinkUrl}>Community</Link> section.</InfoBox>
                    <UserOpinionEntry
                        slug='community_expected_planning_application'
                        title={buildingUserFields.community_expected_planning_application.title}
                        tooltip={buildingUserFields.community_expected_planning_application.tooltip}
                        userValue={props.building.community_expected_planning_application}
                        onChange={props.onSaveChange}
                        mode={props.mode}
                    />
                    {props.mapColourScale != "community_expected_planning_application_total" ?
                        <button type="button" className={`map-switcher-inline disabled-state btn btn-outline btn-outline-dark key-button`} onClick={switchToExpectedApplicationMapStyle}>
                            {'Click to view possible locations of future applications/demolitions'}
                        </button>
                        :
                        <></>
                    }
                    <hr/>
                    <UserOpinionEntry
                        slug='community_local_significance'
                        title={buildingUserFields.community_local_significance.title}
                        tooltip={buildingUserFields.community_local_significance.tooltip}
                        userValue={props.building.community_local_significance}

                        onChange={props.onSaveChange}
                        mode={props.mode}
                    />
                    {(props.mapColourScale != "community_local_significance_total") ? 
                        <button type="button" className={`map-switcher-inline enabled-state btn btn-outline btn-outline-dark key-button`} onClick={switchToLocalSignificanceMapStyle}>
                            {'Click to show buildings of local interest.'}
                        </button>
                        :
                        <></>
                    }
                </DataEntryGroup>
            </DataEntryGroup>
            <DataEntryGroup name="Heritage Assets & Building Protection" collapsed={subcat==null || subcat!="7"}>
                <InfoBox>
                Help us produce the most accurate map possible of Ghana's protected buildings: national monuments, World Heritage Sites and buildings in conservation areas. Please add data if missing or click "Verify" where entries are correct.
                </InfoBox>
                <div className={`alert alert-dark`} role="alert" style={{ fontSize: 13, backgroundColor: "#f6f8f9" }}>
                    <i><div><u>Disclaimer</u>: Entries here come from contributors. Where they are used for planning purposes, please check them with the <a href="https://gmmb.gov.gh/">Ghana Museums and Monuments Board</a>, the government agency that looks after Ghana's museums and national monuments, and against <a href="https://whc.unesco.org/en/statesparties/gh">UNESCO's World Heritage List</a>.</div></i>
                </div>
                {props.mapColourScale != "planning_combined" ?
                    <button type="button" className={`map-switcher-inline disabled-state btn btn-outline btn-outline-dark key-button`} onClick={switchToBuildingProtectionMapStyle}>
                        {'Click to see individual protected buildings mapped'}
                    </button>
                    :
                    <></>
                }
                <hr/>
                <LogicalDataEntry
                    slug='planning_world_heritage_site'
                    title={dataFields.planning_world_heritage_site.title}
                    tooltip={dataFields.planning_world_heritage_site.tooltip}
                    value={props.building.planning_world_heritage_site}
                    copy={props.copy}
                    onChange={props.onChange}
                    mode={props.mode}
                />
                <Verification
                    slug="planning_world_heritage_site"
                    allow_verify={props.user !== undefined && props.building.planning_world_heritage_site !== null && !props.edited}
                    onVerify={props.onVerify}
                    user_verified={props.user_verified.hasOwnProperty("planning_world_heritage_site")}
                    user_verified_as={props.user_verified.planning_world_heritage_site}
                    verified_count={props.building.verified.planning_world_heritage_site}
                />
                {(props.building.planning_world_heritage_site == null || props.building.planning_world_heritage_site == false) ? <></> :
                    <>
                        <NumericDataEntryWithFormattedLink
                            title={dataFields.planning_world_list_id.title}
                            slug="planning_world_list_id"
                            value={props.building.planning_world_list_id}
                            tooltip={dataFields.planning_world_list_id.tooltip}
                            mode={props.mode}
                            copy={props.copy}
                            onChange={props.onChange}
                            placeholder="add ID here"
                            linkTargetFunction={(id: String) => { return "https://whc.unesco.org/en/list/" + id } }
                            linkDescriptionFunction={(id: String) => { return "UNESCO Link" } }
                        />
                        <Verification
                            slug="planning_world_list_id"
                            allow_verify={props.user !== undefined && props.building.planning_world_list_id !== null && !props.edited}
                            onVerify={props.onVerify}
                            user_verified={props.user_verified.hasOwnProperty("planning_world_list_id")}
                            user_verified_as={props.user_verified.planning_world_list_id}
                            verified_count={props.building.verified.planning_world_list_id}
                        />
                    </>
                }
                {props.mapColourScale != "planning_world_heritage_buildings" ?
                    <button type="button" className={`map-switcher-inline disabled-state btn btn-outline btn-outline-dark key-button`} onClick={switchToBuildingProtectionWorldHeritageMapStyle}>
                        {'Click to see buildings within World Heritage Sites'}
                    </button>
                    :
                    <></>
                }
                <hr/>
                <LogicalDataEntry
                    slug='planning_listed'
                    title={dataFields.planning_listed.title}
                    tooltip={dataFields.planning_listed.tooltip}
                    value={props.building.planning_listed}
                    copy={props.copy}
                    onChange={props.onChange}
                    mode={props.mode}
                />
                <Verification
                    slug="planning_listed"
                    allow_verify={props.user !== undefined && props.building.planning_listed !== null && !props.edited}
                    onVerify={props.onVerify}
                    user_verified={props.user_verified.hasOwnProperty("planning_listed")}
                    user_verified_as={props.user_verified.planning_listed}
                    verified_count={props.building.verified.planning_listed}
                />
                {props.building.planning_listed != null &&
                    <>
                        <SelectDataEntry
                            title={dataFields.planning_listed_source_type.title}
                            slug="planning_listed_source_type"
                            value={props.building.planning_listed_source_type}
                            mode={props.mode}
                            copy={props.copy}
                            onChange={props.onChange}
                            tooltip={dataFields.planning_listed_source_type.tooltip}
                            options={dataFields.planning_listed_source_type.items}
                            placeholder={dataFields.planning_listed_source_type.example}
                        />
                        <Verification
                            slug="planning_listed_source_type"
                            allow_verify={props.user !== undefined && props.building.planning_listed_source_type !== null && !props.edited}
                            onVerify={props.onVerify}
                            user_verified={props.user_verified.hasOwnProperty("planning_listed_source_type")}
                            user_verified_as={props.user_verified.planning_listed_source_type}
                            verified_count={props.building.verified.planning_listed_source_type}
                        />
                        {(props.building.planning_listed_source_type == dataFields.planning_listed_source_type.items[0] ||
                            props.building.planning_listed_source_type == dataFields.planning_listed_source_type.items[1] ||
                            props.building.planning_listed_source_type == null) ? <></> :
                            <MultiDataEntry
                                slug='planning_listed_source_links'
                                title={dataFields.planning_listed_source_links.title}
                                tooltip={dataFields.planning_listed_source_links.tooltip}
                                isUrl={true}
                                placeholder={'https://...'}
                                editableEntries={true}
                                value={props.building.planning_listed_source_links}
                                onChange={props.onChange}
                                mode={props.mode}
                                copy={props.copy}
                            />
                        }
                    </>
                }
                {/*
                  * National monument in plain words, with how the contributor knows as a source; importance to a
                  * community only where the city setting switches it on, as it can reveal sacred places.
                  * Ticket: docs/tickets/location-search/issues/30-heritage-question-for-ghana.md (ADR-0037)
                  */}
                {config.communityHeritageQuestion === true &&
                    <>
                        <hr/>
                        <div className={`alert alert-dark`} role="alert" style={{ fontSize: 13, backgroundColor: "#f6f8f9" }}>
                            <i>Please do not add places that their custodians want kept private, and do not write personal names.</i>
                        </div>
                        <LogicalDataEntry
                            slug='heritage_community_importance'
                            title={dataFields.heritage_community_importance.title}
                            tooltip={dataFields.heritage_community_importance.tooltip}
                            value={props.building.heritage_community_importance}
                            copy={props.copy}
                            onChange={props.onChange}
                            mode={props.mode}
                        />
                        <Verification
                            slug="heritage_community_importance"
                            allow_verify={props.user !== undefined && props.building.heritage_community_importance !== null && !props.edited}
                            onVerify={props.onVerify}
                            user_verified={props.user_verified.hasOwnProperty("heritage_community_importance")}
                            user_verified_as={props.user_verified.heritage_community_importance}
                            verified_count={props.building.verified.heritage_community_importance}
                        />
                        {props.building.heritage_community_importance === true &&
                            <>
                                <MultiSelectDataEntry
                                    slug='heritage_community_recognised_by'
                                    title={dataFields.heritage_community_recognised_by.title}
                                    value={props.building.heritage_community_recognised_by}
                                    onChange={props.onChange}
                                    options={
                                        Object.entries(dataFields.heritage_community_recognised_by.fields)
                                        .map(([key, definition]) => ({
                                            key,
                                            label: definition.title
                                        }))
                                    }
                                    mode={props.mode}
                                    copy={props.copy}
                                />
                                <TextboxDataEntry
                                    slug='heritage_community_importance_why'
                                    title={dataFields.heritage_community_importance_why.title}
                                    tooltip={dataFields.heritage_community_importance_why.tooltip}
                                    value={props.building.heritage_community_importance_why}
                                    onChange={props.onChange}
                                    mode={props.mode}
                                    copy={props.copy}
                                    maxLength={300}
                                />
                                <SelectDataEntry
                                    title={dataFields.heritage_community_importance_source_type.title}
                                    slug="heritage_community_importance_source_type"
                                    value={props.building.heritage_community_importance_source_type}
                                    mode={props.mode}
                                    copy={props.copy}
                                    onChange={props.onChange}
                                    tooltip={dataFields.heritage_community_importance_source_type.tooltip}
                                    options={dataFields.heritage_community_importance_source_type.items}
                                    placeholder={dataFields.heritage_community_importance_source_type.example}
                                />
                                <Verification
                                    slug="heritage_community_importance_source_type"
                                    allow_verify={props.user !== undefined && props.building.heritage_community_importance_source_type !== null && !props.edited}
                                    onVerify={props.onVerify}
                                    user_verified={props.user_verified.hasOwnProperty("heritage_community_importance_source_type")}
                                    user_verified_as={props.user_verified.heritage_community_importance_source_type}
                                    verified_count={props.building.verified.heritage_community_importance_source_type}
                                />
                                {(props.building.heritage_community_importance_source_type == dataFields.heritage_community_importance_source_type.items[0] ||
                                    props.building.heritage_community_importance_source_type == dataFields.heritage_community_importance_source_type.items[1] ||
                                    props.building.heritage_community_importance_source_type == null) ? <></> :
                                    <MultiDataEntry
                                        slug='heritage_community_importance_source_links'
                                        title={dataFields.heritage_community_importance_source_links.title}
                                        tooltip={dataFields.heritage_community_importance_source_links.tooltip}
                                        isUrl={true}
                                        placeholder={'https://...'}
                                        editableEntries={true}
                                        value={props.building.heritage_community_importance_source_links}
                                        onChange={props.onChange}
                                        mode={props.mode}
                                        copy={props.copy}
                                    />
                                }
                            </>
                        }
                    </>
                }
                <hr/>
                <LogicalDataEntry
                    slug='planning_in_conservation_area'
                    title={dataFields.planning_in_conservation_area.title}
                    tooltip={dataFields.planning_in_conservation_area.tooltip}
                    value={props.building.planning_in_conservation_area}
                    copy={props.copy}
                    onChange={props.onChange}
                    mode={props.mode}
                />
                <Verification
                    slug="planning_in_conservation_area"
                    allow_verify={props.user !== undefined && props.building.planning_in_conservation_area !== null && !props.edited}
                    onVerify={props.onVerify}
                    user_verified={props.user_verified.hasOwnProperty("planning_in_conservation_area")}
                    user_verified_as={props.user_verified.planning_in_conservation_area}
                    verified_count={props.building.verified.planning_in_conservation_area}
                />
                {(props.building.planning_in_conservation_area == null || props.building.planning_in_conservation_area == false) ? <></> :
                    <>
                        <DataEntry
                            title={dataFields.planning_in_conservation_area_url.title}
                            slug="planning_in_conservation_area_url"
                            value={props.building.planning_in_conservation_area_url}
                            tooltip={dataFields.planning_in_conservation_area_url.tooltip}
                            mode={props.mode}
                            copy={props.copy}
                            onChange={props.onChange}
                            isUrl={true}
                            placeholder="Please add relevant link here"
                            />
                        <Verification
                            slug="planning_in_conservation_area_url"
                            allow_verify={props.user !== undefined && props.building.planning_in_conservation_area_url !== null && !props.edited}
                            onVerify={props.onVerify}
                            user_verified={props.user_verified.hasOwnProperty("planning_in_conservation_area_url")}
                            user_verified_as={props.user_verified.planning_in_conservation_area_url}
                            verified_count={props.building.verified.planning_in_conservation_area_url}
                        />
                    </>
                }
            </DataEntryGroup>  
        </Fragment>
    );
};
const PlanningConservationContainer = withCopyEdit(PlanningConservationView);

export default PlanningConservationContainer;
