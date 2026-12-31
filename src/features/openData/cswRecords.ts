import { childElement, childElements, childText, elementText } from '../dataSources/capabilities';

export interface RecordLink {
  url: string;
  protocol: string;
  name: string;
  description: string;
}

export interface CatalogueRecord {
  id: string;
  title: string;
  publisher: string | null;
  licence: string | null;
  summary: string | null;
  links: RecordLink[];
}

const descendants = (parent: Element | undefined, ...localNames: string[]) =>
  localNames.flatMap((localName) => [...(parent?.getElementsByTagNameNS('*', localName) ?? [])]);

const unique = (texts: string[]) => [...new Set(texts.filter(Boolean))];

// records in several languages have the main language first and the others in LocalisedCharacterString
function isoText(element: Element | undefined): string {
  const english = descendants(element, 'LocalisedCharacterString').find((text) => /^#en/i.test(text.getAttribute('locale') ?? ''));
  return elementText(english) || elementText(element?.firstElementChild ?? undefined);
}

function isoPublisher(identification: Element | undefined): string | null {
  const parties = descendants(identification, 'CI_ResponsibleParty').map((party) => ({
    name: isoText(childElement(party, 'organisationName')),
    role: childElement(party, 'role')?.firstElementChild?.getAttribute('codeListValue') ?? '',
  }));
  const named = parties.filter(({ name }) => name !== '');
  const [party] = [...['publisher', 'owner'].flatMap((role) => named.filter((candidate) => candidate.role === role)), ...named];
  return party?.name ?? null;
}

// germany's records repeat the name of the licence as JSON
const isReadable = (text: string) => !text.startsWith('{');

export function isoRecord(metadata: Element): CatalogueRecord {
  const identification = childElement(metadata, 'identificationInfo')?.firstElementChild ?? undefined;
  const citation = childElement(identification, 'citation')?.firstElementChild ?? undefined;
  // the online resources of a contact are web pages of the organisation
  const linking = [childElement(metadata, 'distributionInfo'), ...descendants(identification, 'containsOperations')];
  return {
    id: isoText(childElement(metadata, 'fileIdentifier')),
    title: isoText(childElement(citation, 'title')) || 'Untitled',
    publisher: isoPublisher(identification),
    licence: unique(descendants(identification, 'otherConstraints', 'useLimitation').map(isoText).filter(isReadable)).join(' ') || null,
    summary: isoText(childElement(identification, 'abstract')) || null,
    links: linking.flatMap((part) =>
      descendants(part, 'CI_OnlineResource').map((resource) => ({
        url: childText(childElement(resource, 'linkage'), 'URL'),
        protocol: isoText(childElement(resource, 'protocol')),
        name: isoText(childElement(resource, 'name')),
        description: isoText(childElement(resource, 'description')),
      })),
    ),
  };
}

// geonetwork puts these codes of ISO 19139 in place of a licence
const RESTRICTION_CODES = ['otherRestrictions', 'license', 'copyright', 'unrestricted', 'restricted', 'intellectualPropertyRights'];

export function dublinCoreRecord(record: Element): CatalogueRecord {
  const first = (...localNames: string[]) => localNames.map((localName) => childText(record, localName)).find((text) => text !== '') ?? null;
  const rights = ['license', 'rights', 'accessRights'].flatMap((localName) => childElements(record, localName).map(elementText));
  return {
    id: childText(record, 'identifier'),
    title: first('title') ?? 'Untitled',
    publisher: first('publisher', 'creator'),
    licence: unique(rights.filter((text) => !RESTRICTION_CODES.includes(text))).join(' ') || null,
    summary: first('abstract', 'description'),
    links: [...childElements(record, 'references'), ...childElements(record, 'URI')].map((element) => ({
      url: elementText(element),
      protocol: element.getAttribute('scheme') ?? element.getAttribute('protocol') ?? '',
      name: element.getAttribute('name')?.trim() ?? '',
      description: element.getAttribute('description')?.trim() ?? '',
    })),
  };
}
