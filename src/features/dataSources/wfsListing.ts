import { childElement, childElements, childText, elementText, serviceOperation, owsBounds, providerName } from './capabilities';
import { addListedService } from './ogcService';
import type { ServiceListing, ServiceRowAction } from './serviceListing';
import { layerAddress } from './wmsListing';

function outputFormats(root: Element): string[] {
  const operation = serviceOperation(root, 'GetFeature');
  const parameter = operation && childElements(operation, 'Parameter').find((element) => element.getAttribute('name') === 'outputFormat');
  return [...(parameter?.getElementsByTagNameNS('*', 'Value') ?? [])].map(elementText);
}

function serviceProblem(root: Element, geojsonFormat: string | undefined): string | null {
  const version = root.getAttribute('version') ?? '';
  if (!version.startsWith('2.')) return `The service answers WFS ${version}, and WFS 2.0 is needed.`;
  return geojsonFormat ? null : 'The service does not give its features as GeoJSON.';
}

export function wfsListing(address: string, root: Element): ServiceListing {
  const formats = outputFormats(root);
  const geojsonFormat = formats.find((format) => format === 'application/json') ?? formats.find((format) => /json/i.test(format));
  const problem = serviceProblem(root, geojsonFormat);
  const list = childElement(root, 'FeatureTypeList');
  const attribution = providerName(root);
  return {
    title: childText(childElement(root, 'ServiceIdentification'), 'Title') || 'WFS',
    rows: childElements(list ?? root, 'FeatureType').map((featureType) => {
      const name = childText(featureType, 'Name');
      const title = childText(featureType, 'Title') || name;
      const url = layerAddress(address, { typenames: name, outputformat: geojsonFormat ?? '' });
      const action: ServiceRowAction = problem
        ? { notDrawable: problem }
        : { addToMap: (credit) => addListedService({ name: title, type: 'wfs', url, attribution: credit ?? attribution, bounds: owsBounds(featureType) }) };
      return { title, name, group: null, kind: 'WFS', action };
    }),
  };
}
