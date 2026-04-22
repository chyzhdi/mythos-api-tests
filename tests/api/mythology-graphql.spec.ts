import {
    createSoul,
    getGraphqlUrl,
    type GraphqlResponseBody,
    type SoulDetails,
} from '../../src/api/graphql';
import { expect, test } from '../fixtures/api-test';
import { expectJsonContentType } from '../support/contract-assertions';
test.use({ ignoreHTTPSErrors: true });
type ApiRequestDebug = {
    method: string;
    url: string;
    headers?: Record<string, string>;
    body?: unknown;
};

const graphqlUrl = getGraphqlUrl();

const createGraphqlMetadata = (
    label: string,
    body: {
        operationName: string;
        query: string;
        variables: Record<string, unknown> | null;
    },
    token?: string,
): {
    label: string;
    request: ApiRequestDebug;
} => ({
    label,
    request: {
        method: 'POST',
        url: graphqlUrl,
        headers: {
            'content-type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body,
    },
});

test('GraphQL createSoul returns an error when called without a token', { tag: '@graphql' }, async ({
    request,
    debugApiCall,
}) => {
    const soulName = 'Unauthorized Soul';

    const unauthorizedResponse = await test.step('Attempt to create a soul without JWT', async () =>
        debugApiCall(
            createGraphqlMetadata(
                'Create a GraphQL soul (Unauthorized)',
                {
                    operationName: 'CreateSoul',
                    query: `
            mutation CreateSoul($input: SoulInput!) {
              createSoul(input: $input) {
                id
                name
              }
            }
          `,
                    variables: {
                        input: {
                            name: soulName,
                            weight: 10,
                        },
                    },
                },
            ),
            () => createSoul(request, '', { name: soulName, weight: 10 }),
        ),
    );

    await expect(unauthorizedResponse).toBeOK();
    expectJsonContentType(unauthorizedResponse);

    const body = (await unauthorizedResponse.json()) as GraphqlResponseBody<{ createSoul: SoulDetails | null }>;

    await test.step('Verify the GraphQL error response for unauthorized access', async () => {
        expect(body.errors).toBeDefined();
        expect(body.errors!.length).toBeGreaterThan(0);

        const firstError = body.errors![0]!;
        expect(firstError.message.toLowerCase()).toMatch(/unauthorized|not authenticated|token|авторизован/);
        expect(body.data?.createSoul).toBeNull();
    });
});

