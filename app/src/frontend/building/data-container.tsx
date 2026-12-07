import React from 'react';
import { NavLink, Redirect } from 'react-router-dom';
import Confetti from 'canvas-confetti';
import _ from 'lodash';

import { apiPost } from '../apiHelpers';
import { sendBuildingUpdate } from '../api-data/building-update';
import ErrorBox from '../components/error-box';
import InfoBox from '../components/info-box';
import { compareObjects } from '../helpers';
import { Building, BuildingEdits, BuildingUserAttributes, UserVerified } from '../models/building';
import { BuildingMapTileset } from '../config/tileserver-config';
import { User } from '../models/user';

import ContainerHeader from './container-header';
import { CategoryViewProps, CopyProps } from './data-containers/category-view-props';
import { CopyControl } from './header-buttons/copy-control';
import { ViewEditControl } from './header-buttons/view-edit-control';

import './data-container.css';

import { EditHistoryLatest } from './edit-history/edit-history-latest';

interface DataContainerProps {
    title: string;
    cat: string;
    intro: string;
    help: string;

    user?: User;
    mode: 'view' | 'edit';
    building?: Building;
    user_verified?: any;
    onBuildingUpdate: (buildingId: number, updatedData: Building) => void;
    onUserVerifiedUpdate: (buildingId: number, updatedData: UserVerified) => void;

    mapColourScale: BuildingMapTileset;
    onMapColourScale: (x: BuildingMapTileset) => void;
}

interface DataContainerState {
    error: string | undefined;
    copying: boolean;
    /** Fields the contributor has ticked (true) or unticked (false) since the building was loaded */
    copy_choices: {[key: string]: boolean};
    /** Fields shown with a "Copy" tick box, each with the number of tick boxes it has on screen */
    copyable_keys: {[key: string]: number};
    currentBuildingId: number | undefined;
    currentBuildingRevisionId: number | undefined;
    buildingEdits: BuildingEdits;
}

/** Fields left unticked when copying starts: counts and flags the site keeps itself */
const notCopiedUnlessTicked = [
    'current_landuse_order',
    'current_landuse_verified',
    'planning_list_grade',
    'likes_total',
    'community_type_worth_keeping_total',
    'community_local_significance_total',
    'community_expected_planning_application_total',
    'typology_original_use',
    'typology_original_use_verified'
];

export type DataContainerType = React.ComponentType<DataContainerProps>;

/**
 * Shared functionality for view/edit forms
 *
 * See React Higher-order-component docs for the pattern
 * - https://reactjs.org/docs/higher-order-components.html
 *
 * @param WrappedComponent
 */
const withCopyEdit: (wc: React.ComponentType<CategoryViewProps>) => DataContainerType = (WrappedComponent: React.ComponentType<CategoryViewProps>) => {
    return class DataContainer extends React.Component<DataContainerProps, DataContainerState> {
        constructor(props) {
            super(props);

            this.state = {
                error: undefined,
                copying: false,
                copy_choices: {},
                copyable_keys: {},
                buildingEdits: {},
                currentBuildingId: undefined,
                currentBuildingRevisionId: undefined
            };

            this.handleChange = this.handleChange.bind(this);
            this.handleReset = this.handleReset.bind(this);
            this.handleSubmit = this.handleSubmit.bind(this);
            this.handleVerify = this.handleVerify.bind(this);
            this.handleSaveAdd = this.handleSaveAdd.bind(this);
            this.handleSaveChange = this.handleSaveChange.bind(this);

            this.toggleCopying = this.toggleCopying.bind(this);
            this.toggleCopyAttribute = this.toggleCopyAttribute.bind(this);
            this.isCopyingKey = this.isCopyingKey.bind(this);
            this.registerCopyable = this.registerCopyable.bind(this);
        }

        static getDerivedStateFromProps(props, state): Partial<DataContainerState> | null {
            const newBuildingId = props.building == undefined ? undefined : props.building.building_id;
            const newBuildingRevisionId = props.building == undefined ? undefined : props.building.revision_id;

            if(newBuildingId !== state.currentBuildingId || newBuildingRevisionId > state.currentBuildingRevisionId) {
                return {
                    error: undefined,
                    copying: false,
                    copy_choices: {},
                    buildingEdits: {},
                    currentBuildingId: newBuildingId,
                    currentBuildingRevisionId: newBuildingRevisionId
                };
            }

            return null;
        }

        /**
         * Enter or exit "copying" state - allow user to select attributes to copy
         */
        toggleCopying() {
            this.setState({
                copying: !this.state.copying
            });
        }

        /**
         * Tick or untick a field to copy (accumulate while in "copying" state)
         *
         * @param {string} key
         */
        toggleCopyAttribute(key: string) {
            this.setState(state => ({
                copy_choices: {...state.copy_choices, [key]: !(state.copy_choices[key] ?? this.isTickedAtFirst(key))}
            }));
        }

        /** Whether a field's "Copy" tick box is ticked: the contributor's choice, or else as it started */
        isCopyingKey(key: string): boolean {
            return this.state.copy_choices[key] ?? this.isTickedAtFirst(key);
        }

        /** A "Copy" tick box starts ticked when the building has a value for the field */
        isTickedAtFirst(key: string): boolean {
            return this.props.building?.[key] != null && !notCopiedUnlessTicked.includes(key);
        }

        /**
         * A field's "Copy" tick box calls this when it appears, and the function returned when it goes.
         * Only fields shown with a tick box are copied: a field the category does not show, or shows
         * without a tick box, is never pasted onto other buildings.
         * Ticket: docs/tickets/location-search/issues/35-copy-pastes-fields-not-on-screen.md
         */
        registerCopyable(key: string): () => void {
            const changeTickBoxCount = (change: number) => this.setState(state => {
                const keys = {...state.copyable_keys};
                const count = (keys[key] ?? 0) + change;
                if (count > 0) {
                    keys[key] = count;
                } else {
                    delete keys[key];
                }
                return { copyable_keys: keys };
            });
            changeTickBoxCount(1);
            return () => changeTickBoxCount(-1);
        }

        isEdited() {
            // check if the edits object has any fields
            return !_.isEmpty(this.state.buildingEdits);
        }

        clearEdits() {
            this.setState({
                buildingEdits: {}
            });
        }

        getEditedBuilding() {
            if(this.isEdited()) {
                return Object.assign({}, this.props.building, this.state.buildingEdits);
            } else {
                return {...this.props.building};
            }
        }

        updateBuildingState(key: string, value: any) {
            const newBuilding = this.getEditedBuilding();
            newBuilding[key] = value;
            const [forwardPatch] = compareObjects(this.props.building, newBuilding);

            this.setState({
                buildingEdits: forwardPatch
            });
        }

        /**
         * Handle update directly
         * - e.g. as callback from MultiTextInput where we set a list of strings
         *
         * @param {String} name
         * @param {*} value
         */
        handleChange(name: string, value: any) {
            this.updateBuildingState(name, value);
        }

        handleReset() {
            this.clearEdits();
        }

        async doSubmit(edits: Partial<Building & BuildingUserAttributes>) {
            this.setState({error: undefined});
            
            try {
                const buildingUpdate = await sendBuildingUpdate(this.props.building.building_id, edits);
                const updatedBuilding = Object.assign({}, this.props.building, buildingUpdate);
                this.props.onBuildingUpdate(this.props.building.building_id, updatedBuilding);
            } catch(error) {
                this.setState({ error });
            }
        }

        async handleSubmit(event) {
            event.preventDefault();
            
            this.doSubmit(this.state.buildingEdits);
        }

        async handleSaveAdd(slug: string, newItem: any) {
            if(this.props.building[slug] != undefined && !Array.isArray(this.props.building[slug])) {
                this.setState({error: 'Unexpected error'});
                console.error(`Trying to add a new item to a field (${slug}) which is not an array`);
                return;
            }
            
            if(this.isEdited()) {
                this.setState({error: 'Cannot save a new record when there are unsaved edits to existing records'});
                return;
            }
            
            const edits = {
                [slug]: [...(this.props.building[slug] ?? []), newItem]
            };
            
            this.doSubmit(edits);
        }

        async handleSaveChange(slug: string, value: any) {
            if(this.isEdited()) {
                this.setState({ error: 'Cannot change this value when there are other unsaved edits. Save or discard the other edits first.'});
                return;
            }

            const edits = {
                [slug]: value
            };

            this.doSubmit(edits);
        }

        async handleVerify(slug: string, verify: boolean, x: number, y: number) {
            const verifyPatch = {};
            if (verify) {
                verifyPatch[slug] = this.props.building[slug];
            } else {
                verifyPatch[slug] = null;
            }

            try {
                const data = await apiPost(
                    `/api/buildings/${this.props.building.building_id}/verify.json`,
                    verifyPatch
                );

                if (data.error) {
                    this.setState({error: data.error});
                    // refused: nothing more to save, and saving would clear the message
                    return;
                } else {
                    if (verify) {
                        Confetti({
                            angle: 60,
                            disableForReducedMotion: true,
                            particleCount: 200,
                            ticks: 300,
                            origin: {x, y},
                            zIndex: 2000
                        });
                    }
                    this.props.onUserVerifiedUpdate(this.props.building.building_id, data);
                }
            } catch(err) {
                this.setState({error: err});
                return;
            }
            
            if (slug == 'current_landuse_group'){
                const edits = {
                    'current_landuse_verified': true
                };

                this.doSubmit(edits);
            }
            if (slug == 'typology_original_use'){
                const edits = {
                    'typology_original_use_verified': true
                };

                this.doSubmit(edits);
            }
            console.log(slug + " verify button clicked")
        }

        render() {
            const currentBuilding = this.getEditedBuilding();

            const values_to_copy = {};
            for (const key of Object.keys(this.state.copyable_keys)) {
                if (this.isCopyingKey(key)) {
                    values_to_copy[key] = currentBuilding[key];
                }
            }
            const data_string = JSON.stringify(values_to_copy);
            const copy: CopyProps = {
                copying: this.state.copying,
                toggleCopying: this.toggleCopying,
                toggleCopyAttribute: this.toggleCopyAttribute,
                copyingKey: this.isCopyingKey,
                registerCopyable: this.registerCopyable
            };

            const headerBackLink = `/${this.props.mode}/categories${this.props.building != undefined ? `/${this.props.building.building_id}` : ''}`;
            const edited = this.isEdited();

            return (
                <section
                    id={this.props.cat}
                    className="data-section">
                <ContainerHeader
                    cat={this.props.cat}
                    title={this.props.title}
                >
                {
                    this.props.help && !copy.copying?
                        <a
                            className="icon-button help"
                            title="Find out more"
                            href={this.props.help}>
                            About
                        </a>
                    : null
                }
                {
                    this.props.building != undefined ?
                        <>
                            <CopyControl
                                cat={this.props.cat}
                                data_string={data_string}
                                copying={copy.copying}
                                toggleCopying={copy.toggleCopying}
                            />
                            {
                                !copy.copying ?
                                <>
                                    <NavLink
                                        className="icon-button history"
                                        to={`/${this.props.mode}/${this.props.cat}/${this.props.building.building_id}/history`}
                                    >Edit History</NavLink>
                                    <ViewEditControl
                                        cat={this.props.cat}
                                        mode={this.props.mode}
                                        building={this.props.building}
                                    />
                                </>
                                :
                                null
                            }
                        </>
                    : null
                }
                </ContainerHeader>
                <div className="section-body">
                <InfoBox>
                    {this.props.intro}&nbsp;
                    {(this.props.title !== "Community") ? 
                        "Can you help us capture and verify this information?" 
                        : 
                        "" 
                    }
                </InfoBox>
                <EditHistoryLatest
                    building={this.props.building}
                />
                {
                        this.props.building != undefined ?
                            // The form saves only through the script (handleSubmit). It has no action because the
                            // server has no handler that saves a posted form. POST is there so that a submit before
                            // the script has loaded never puts field values in the address.
                            <form
                                method="POST"
                                onSubmit={this.handleSubmit}>
                                    {/* this disabled button prevents form submission on enter - see https://stackoverflow.com/a/51507806/1478817 */}
                                    <button type="submit" disabled style={{display: 'none'}}></button>
                                {
                                    this.props.mode === 'edit' ?
                                        <div className='edit-bar'>
                                            {this.state.error && <ErrorBox msg={this.state.error} />}
                                            {
                                                this.props.cat !== 'like' && // special-case for likes
                                                    <div className="buttons-container with-space">
                                                        <button
                                                            type="submit"
                                                            className="btn btn-primary"
                                                            disabled={!edited}
                                                            aria-disabled={!edited}
                                                        >
                                                            Save edits
                                                        </button>
                                                        {
                                                            edited ?
                                                                <button
                                                                    type="button"
                                                                    className="btn btn-warning"
                                                                    onClick={this.handleReset}
                                                                    >
                                                                    Discard edits
                                                                </button> :
                                                                null
                                                        }
                                                    </div>
                                                    
                                            }
                                        </div>
                                        : null
                                }
                                <hr/>
                                <WrappedComponent
                                    intro={this.props.intro}
                                    building={currentBuilding}
                                    mode={this.props.mode}
                                    edited={edited}
                                    copy={copy}
                                    onChange={this.handleChange}
                                    onVerify={this.handleVerify}
                                    onSaveAdd={this.handleSaveAdd}
                                    onSaveChange={this.handleSaveChange}
                                    user_verified={this.props.user_verified}
                                    user={this.props.user}
                                    mapColourScale={this.props.mapColourScale}
                                    onMapColourScale={this.props.onMapColourScale}
                                />
                            </form> :
                            <InfoBox msg="Select a building to add, view or amend the data"></InfoBox>
                }
                <hr/>
                </div>
                
                </section>
            );
        }
    };
};

export default withCopyEdit;
