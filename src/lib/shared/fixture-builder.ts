export type AudienceFixture = {
  id: string;
  workId: string;
  requestLabel: string;
  requestText: string;
  prompt: string;
  fixtureResponse: string;
};

type FixtureDefinition = Omit<AudienceFixture, "prompt"> & {
  promptBody: string;
};

export function defineFixtures(
  fixtures: readonly FixtureDefinition[]
): readonly AudienceFixture[] {
  return fixtures.map(({ promptBody, ...fixture }) => ({
    ...fixture,
    prompt: `[WORK_ID:${fixture.workId}] ${promptBody}`
  }));
}
