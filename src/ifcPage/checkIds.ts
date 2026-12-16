import { auditIDSDocument, createTranslationService, validateIDS, type IDSRequirementResult } from '@ifc-lite/ids';
import { createDataAccessor } from '@ifc-lite/ids/bridge';
import { IfcParser } from '@ifc-lite/parser';

export interface IdsRequest {
  idsFile: File;
  ifcFile: File;
}

export interface IdsFailedElement {
  expressId: number;
  name: string;
  reason: string;
}

export interface IdsFailedRequirement {
  id: string;
  title: string;
  failed: IdsFailedElement[];
  addableProperty: { key: string; exampleValue: string | boolean } | null;
}

export interface IdsSpecificationCheck {
  id: string;
  name: string;
  passed: boolean;
  passedExpressIds: number[];
  applicableCount: number;
  note: string | null;
  failedRequirements: IdsFailedRequirement[];
}

export interface IdsReport {
  title: string;
  mistakesInTheIds: string[];
  specifications: IdsSpecificationCheck[];
}

function isMissingProperty({ failure }: IDSRequirementResult): boolean {
  return failure?.type === 'PROPERTY_MISSING' || failure?.type === 'PSET_MISSING';
}

function addablePropertyOf(outcome: IDSRequirementResult): IdsFailedRequirement['addableProperty'] {
  const { facet } = outcome.requirement;
  if (facet.type !== 'property' || !isMissingProperty(outcome)) return null;
  const { propertySet, baseName, dataType } = facet;
  if (propertySet.type !== 'simpleValue' || baseName.type !== 'simpleValue') return null;
  if (dataType && dataType.type !== 'simpleValue') return null;
  const key = `${propertySet.value}.${baseName.value}`;
  // tiletopia writes an added text as IFCLABEL and an added boolean as IFCBOOLEAN
  if (!dataType || dataType.value === 'IFCLABEL') return { key, exampleValue: '' };
  return dataType.value === 'IFCBOOLEAN' ? { key, exampleValue: false } : null;
}

export async function checkIds({ idsFile, ifcFile }: IdsRequest): Promise<IdsReport> {
  const audit = await auditIDSDocument(await idsFile.text());
  const errors = audit.issues.filter(({ severity }) => severity === 'error');
  const mistakesInTheIds = [...new Set(errors.map(({ message }) => message))];
  const document = audit.parsedDocument;
  if (!document) throw new Error(`The IDS file cannot be read: ${mistakesInTheIds.join(' ')}`);
  const store = await new IfcParser().parseColumnar(await ifcFile.arrayBuffer());
  const { specificationResults } = await validateIDS(
    document,
    createDataAccessor(store),
    { modelId: ifcFile.name, schemaVersion: store.schemaVersion, entityCount: store.entityCount },
    { translator: createTranslationService('en') },
  );
  const specifications = specificationResults.map((result): IdsSpecificationCheck => {
    const failedByRequirementId = new Map<string, IdsFailedRequirement>();
    for (const element of result.entityResults) {
      for (const outcome of element.requirementResults) {
        if (outcome.status !== 'fail') continue;
        const { id } = outcome.requirement;
        const requirement = failedByRequirementId.get(id) ?? {
          id,
          title: outcome.failure?.field ?? outcome.checkedDescription,
          failed: [],
          addableProperty: addablePropertyOf(outcome),
        };
        requirement.failed.push({
          expressId: element.expressId,
          name: element.entityName || element.entityType,
          reason: isMissingProperty(outcome)
            ? 'The property is missing.'
            : (outcome.failureReason ?? outcome.checkedDescription),
        });
        failedByRequirementId.set(id, requirement);
      }
    }
    const cardinality = result.cardinalityResult;
    return {
      id: result.specification.id,
      name: result.specification.name,
      passed: result.status !== 'fail',
      passedExpressIds: result.entityResults.filter(({ passed }) => passed).map(({ expressId }) => expressId),
      applicableCount: result.applicableCount,
      note: result.error ?? (cardinality && !cardinality.passed ? cardinality.message : null),
      failedRequirements: [...failedByRequirementId.values()],
    };
  });
  return { title: document.info.title, mistakesInTheIds, specifications };
}
