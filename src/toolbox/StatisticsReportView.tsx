import { Stack, Table, Text } from '@mantine/core';
import type {
  CategoryReference,
  GwrReport,
  HotSpotReport,
  LocalMoranReport,
  MoranReport,
  OlsReport,
  StatisticsReport,
} from './statistics';

const SIGNIFICANCE_LEVEL = 0.05;
// the limit in the Esri documentation for redundant variables
const VIF_LIMIT = 7.5;
const CONDITION_NUMBER_LIMIT = 30;

const formatNumber = (value: number) => String(Number(value.toPrecision(4)));
const formatP = (p: number) => (p < 0.001 ? '<0.001' : p.toFixed(3));
const describeP = (p: number) => (p < 0.001 ? 'p <0.001' : `p ${p.toFixed(3)}`);

const describeReferences = (references: CategoryReference[]) =>
  references.map(
    ({ column, reference }) => `The ${column} coefficients are differences from ${reference}.`,
  );

function olsFindings(report: OlsReport): string[] {
  const { residual_moran: moran } = report;
  const findings = describeReferences(report.category_references);
  if (moran.p < SIGNIFICANCE_LEVEL) {
    const result = `(Moran's I ${moran.i.toFixed(3)}, ${describeP(moran.p)})`;
    findings.push(
      moran.z > 0
        ? `Residuals are clustered ${result}. A variable is missing, or the relationship changes across the area. Try GWR.`
        : `Nearby residuals have opposite signs ${result}, so the p values are unreliable.`,
    );
  }
  if (report.koenker_p < SIGNIFICANCE_LEVEL) {
    findings.push(
      `The spread of the residuals changes with the variables (Koenker ${describeP(report.koenker_p)}). Use the robust p values.`,
    );
  }
  if (report.jarque_bera_p < SIGNIFICANCE_LEVEL) {
    findings.push(
      `Residuals are not normally distributed (Jarque-Bera ${describeP(report.jarque_bera_p)}). With few features the p values are unreliable.`,
    );
  }
  const redundant = report.variables.filter(({ vif }) => vif !== null && vif > VIF_LIMIT);
  if (redundant.length > 0) {
    findings.push(
      `${redundant.map(({ name }) => name).join(', ')} repeat what other variables give (VIF above ${VIF_LIMIT}). Remove one.`,
    );
  }
  return findings;
}

function gwrFindings(report: GwrReport): string[] {
  const { residual_moran: moran, bandwidth_search: search } = report;
  const findings = describeReferences(report.category_references);
  if (search?.is_near_upper_limit) {
    findings.push(
      'The best bandwidth covers the whole area, so OLS describes this data as well as GWR.',
    );
  }
  if (search && search.rejected_count > 0) {
    findings.push(
      `${search.rejected_count} of the ${search.candidate_count} bandwidths in the search gave no usable fit.`,
    );
  }
  if (moran.p < SIGNIFICANCE_LEVEL) {
    const result = `(Moran's I ${moran.i.toFixed(3)}, approximate ${describeP(moran.p)})`;
    findings.push(
      moran.z > 0
        ? `Residuals are clustered ${result}. A variable is missing, or the bandwidth is too wide.`
        : `Nearby residuals have opposite signs ${result}. The bandwidth may be too narrow.`,
    );
  }
  if (report.high_condition_number_count > 0) {
    findings.push(
      `${report.high_condition_number_count} features have a condition number above ${CONDITION_NUMBER_LIMIT}, so their coefficients are unreliable.`,
    );
  }
  if (report.high_vif_count > 0) {
    findings.push(
      `${report.high_vif_count} features have variables that repeat each other (VIF above ${VIF_LIMIT}). Remove one.`,
    );
  }
  return findings;
}

function GwrTable({ report }: { report: GwrReport }) {
  const reach =
    report.bandwidth_kind === 'adaptive'
      ? `${report.bandwidth} features`
      : `${formatNumber(report.bandwidth / 1000)} km`;
  return (
    <>
      <Table fz={10} horizontalSpacing={4} verticalSpacing={2} c="white" aria-label="Local coefficients">
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Variable</Table.Th>
            <Table.Th>Min</Table.Th>
            <Table.Th>Median</Table.Th>
            <Table.Th>Max</Table.Th>
            <Table.Th>Significant</Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {report.variables.map((variable) => (
            <Table.Tr key={variable.name}>
              <Table.Td>{variable.name}</Table.Td>
              <Table.Td>{formatNumber(variable.minimum_coefficient)}</Table.Td>
              <Table.Td>{formatNumber(variable.median_coefficient)}</Table.Td>
              <Table.Td>{formatNumber(variable.maximum_coefficient)}</Table.Td>
              <Table.Td>{variable.significant_count}</Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
      <Text size="xs" c="white">
        {`Bandwidth ${reach}, R² ${report.r_squared.toFixed(3)}, AICc ${report.aicc.toFixed(2)}`}
      </Text>
      <Text size="xs" c="white">
        {`Significant is the number of features with |t| at or above ${report.critical_t.toFixed(2)}, corrected for testing every feature.`}
      </Text>
    </>
  );
}

function OlsTable({ report }: { report: OlsReport }) {
  return (
    <>
      <Table fz={10} horizontalSpacing={4} verticalSpacing={2} c="white" aria-label="Coefficients">
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Variable</Table.Th>
            <Table.Th>Coefficient</Table.Th>
            <Table.Th>Error</Table.Th>
            <Table.Th>p</Table.Th>
            <Table.Th>Robust p</Table.Th>
            <Table.Th>VIF</Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {report.variables.map((variable) => (
            <Table.Tr key={variable.name}>
              <Table.Td>{variable.name}</Table.Td>
              <Table.Td>{formatNumber(variable.coefficient)}</Table.Td>
              <Table.Td>{formatNumber(variable.standard_error)}</Table.Td>
              <Table.Td>{formatP(variable.p)}</Table.Td>
              <Table.Td>{variable.robust_p === null ? '' : formatP(variable.robust_p)}</Table.Td>
              <Table.Td>{variable.vif === null ? '' : variable.vif.toFixed(2)}</Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
      <Text size="xs" c="white">
        {`R² ${report.r_squared.toFixed(3)}, adjusted ${report.adjusted_r_squared.toFixed(3)}, F ${formatNumber(report.f)} (${describeP(report.f_p)}), AICc ${report.aicc.toFixed(2)}`}
      </Text>
    </>
  );
}

function moranFinding({ value, moran }: MoranReport): string {
  const result = `Moran's I ${moran.i.toFixed(3)}, z ${moran.z.toFixed(2)}, ${describeP(moran.p)}`;
  if (moran.p >= SIGNIFICANCE_LEVEL) return `${value} has no significant pattern in space (${result}).`;
  return moran.z > 0
    ? `Nearby features have similar ${value} (${result}).`
    : `Nearby features have different ${value} (${result}).`;
}

function significantFindings(
  counts: [number, string][],
  report: LocalMoranReport | HotSpotReport,
): string[] {
  const total = counts.reduce((sum, [count]) => sum + count, 0);
  return [
    total === 0
      ? 'No feature is significant, so the layer is gray.'
      : `${counts.map(([count, label]) => `${count} ${label}`).join(', ')}. The other features are gray.`,
    `${report.uncorrected_significant_count} features have p at or below 0.05 before the correction for testing every feature.`,
  ];
}

function findingsOf(report: StatisticsReport): string[] {
  switch (report.method) {
    case 'ols':
      return olsFindings(report);
    case 'gwr':
      return gwrFindings(report);
    case 'morans_i':
      return [moranFinding(report)];
    case 'local_morans_i':
      return significantFindings(
        [
          [report.high_high_count, 'high-high'],
          [report.low_low_count, 'low-low'],
          [report.high_low_count, 'high-low'],
          [report.low_high_count, 'low-high'],
        ],
        report,
      );
    case 'getis_ord_gi_star':
      return significantFindings(
        [
          [report.hot_spot_count, 'in hot spots'],
          [report.cold_spot_count, 'in cold spots'],
        ],
        report,
      );
  }
}

export function StatisticsReportView({ report }: { report: StatisticsReport }) {
  const findings = findingsOf(report);
  if (report.left_out_count > 0) {
    findings.push(`${report.left_out_count} features are left out, a value or location is missing.`);
  }
  return (
    <Stack gap={4} my={4} data-testid="statistics-report">
      {report.method === 'ols' && <OlsTable report={report} />}
      {report.method === 'gwr' && <GwrTable report={report} />}
      {findings.map((finding) => (
        <Text key={finding} size="xs" c="white">
          {finding}
        </Text>
      ))}
    </Stack>
  );
}
