// The messages a simulated user sends and the tool call the scripted model
// answers each with. Both sides import this table, so a message without a
// scripted reply is an error rather than a silent miss.

export const SITES_FILE = 'candidate-sites.geojson';

export const PROMPTS = [
  {
    name: 'fly',
    message: 'Fly to the harbour.',
    tool: 'viewer_control',
    arguments: { action: 'run', name: 'camera.fly_to', lon: 7.42, lat: 43.73, height: 5000 },
    answerEvent: 'viewer_cmd',
  },
  {
    name: 'voronoi',
    message: 'Draw the area closest to each of my candidate sites.',
    tool: 'voronoi',
    arguments: { input_path: SITES_FILE },
    answerEvent: 'ui_spec',
  },
  {
    name: 'files',
    message: 'Which result files do I have?',
    tool: 'list_outputs',
    arguments: {},
    answerText: /^(Output files|No output files|No outputs directory)/,
  },
  {
    name: 'clusters',
    message: 'Group my candidate sites into five clusters.',
    tool: 'cluster_points',
    arguments: { input_path: SITES_FILE, method: 'kmeans', n_clusters: 5 },
    answerEvent: 'ui_spec',
  },
];
