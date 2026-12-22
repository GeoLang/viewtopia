import {
  BRANCH_TRUNCATED_NOTE,
  fetchBranches,
  fetchDatasets,
} from '../lib/branchFeatures';
import { MAXIMUM_LISTINGS, searchListings } from '../features/listings/listings';
import { BRANCH_TILES_NOTE, drawDatasetBranch } from '../features/scenario/branchLayer';
import {
  DATASET_ARGUMENT_DESCRIPTION,
  DEFAULT_BRANCH_NAME,
  resolveBranch,
  resolveDataset,
} from './branchLookup';
import { registerAction } from './registry';
import { isoMoment, labelOf } from './resolve';

registerAction({
  name: 'dataset.list',
  description: 'List the versioned datasets and the branches each one has.',
  parameters: {},
  reads: true,
  run: async () => {
    const datasets = await fetchDatasets();
    if (datasets.length === 0) return { text: 'There are no datasets.' };
    const lines = await Promise.all(
      datasets.map(async (dataset) => {
        const branches = await fetchBranches(dataset.id);
        return `${labelOf(dataset, datasets)}: ${branches.map((branch) => branch.name).join(', ')}`;
      }),
    );
    return { text: `${datasets.length} datasets. ${lines.join('. ')}.` };
  },
});

registerAction({
  name: 'dataset.search',
  description:
    'Search the published datasets by topic or place, with the licence, version, coverage and size of each.',
  parameters: {
    query: {
      type: 'string',
      description: 'Words that must all appear, e.g. "calgary parcels". Every published dataset if omitted.',
    },
    in_view: { type: 'boolean', description: 'Only datasets that overlap the current map view.' },
  },
  reads: true,
  run: async (args) => {
    const listings = await searchListings((args.query as string) ?? '', { inView: args.in_view === true });
    if (listings.length === 0) return { text: 'No published dataset matches.' };
    const lines = listings.map((listing) =>
      [
        `${listing.name}: ${listing.description}`,
        `${listing.feature_count} ${listing.geometry_type} features`,
        `version ${listing.version}${listing.changed_since_version ? ', edited since' : ''}`,
        `licence ${listing.license} (${listing.license_url})`,
        `credit "${listing.attribution}"`,
        `coverage ${listing.coverage.join(', ')}`,
      ].join('. '),
    );
    const count = `${listings.length}${listings.length === MAXIMUM_LISTINGS ? ' or more' : ''}`;
    return { text: `Published datasets found: ${count}.\n${lines.join('\n')}` };
  },
});

registerAction({
  name: 'dataset.draw_branch',
  description: 'Draw one branch of a dataset on the map, at its head or at a past moment.',
  parameters: {
    dataset: { type: 'string', description: DATASET_ARGUMENT_DESCRIPTION, required: true },
    branch: { type: 'string', description: `Branch id or name, ${DEFAULT_BRANCH_NAME} by default.` },
    at: { type: 'string', description: 'ISO 8601 moment to draw the branch as it stood then.' },
  },
  run: async (args) => {
    const dataset = await resolveDataset(args.dataset as string);
    const branch = await resolveBranch(dataset.id, (args.branch as string) ?? DEFAULT_BRANCH_NAME);
    const at = args.at === undefined ? null : isoMoment('at', args.at as string);
    const { featureCount, isTruncated, isTiled } = await drawDatasetBranch(dataset, branch.id, at);
    if (isTiled) {
      return {
        text: `Added all ${featureCount} features from ${branch.name} of ${dataset.name} as map tiles. ${BRANCH_TILES_NOTE}`,
      };
    }
    const when = at ? ` as it stood at ${at}` : '';
    const note = isTruncated ? ` ${BRANCH_TRUNCATED_NOTE}` : '';
    return {
      text: `Drew ${featureCount} features from ${branch.name} of ${dataset.name}${when}.${note}`,
    };
  },
});
