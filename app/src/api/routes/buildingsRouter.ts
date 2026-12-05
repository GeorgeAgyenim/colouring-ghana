import express from 'express';

import buildingController from '../controllers/buildingController';

const router = express.Router();


// GET buildings
// not implemented - may be useful to GET all buildings, paginated

// GET buildings at point
router.get('/locate', buildingController.getBuildingsByLocation);

router.get('/revision', buildingController.getLatestRevisionId);

router.route('/:building_id.json')
    // GET individual building
    .get(buildingController.getBuildingById)
    // POST building updates
    .post(buildingController.updateBuildingById);


router.get('/:building_id/planning_data.json', buildingController.getBuildingPlanningDataById);

// POST verify building attribute
router.route('/:building_id/verify.json')
    .get(buildingController.getUserVerifiedAttributes)
    .post(buildingController.verifyBuildingAttributes);

router.route('/:building_id/history.json')
    .get(buildingController.getBuildingEditHistoryById);

export default router;
