import * as allure from 'allure-js-commons';
import type { StepContext } from 'allure-js-commons';
import { expect, test } from '../fixtures/api-test';

test.use({ ignoreHTTPSErrors: true });

type MockExchange = {
    label: string;
    request: {
        body?: unknown;
        headers: Record<string, string>;
        method: string;
        url: string;
    };
    response: {
        body: unknown;
        headers?: Record<string, string>;
        status: number;
    };
};

const resolveApiUrls = (): { apiOrigin: string; mythologyUrl: string } => {
    const configuredBaseUrl = process.env.BASE_URL?.trim() || 'https://api.qasandbox.ru/api/';
    const normalizedBaseUrl = configuredBaseUrl.endsWith('/')
        ? configuredBaseUrl
        : `${configuredBaseUrl}/`;

    return {
        apiOrigin: new URL(normalizedBaseUrl).origin,
        mythologyUrl: new URL('mythology', normalizedBaseUrl).toString(),
    };
};

const redactHeaders = (headers: Record<string, string>): Record<string, string> =>
    Object.fromEntries(
        Object.entries(headers).map(([key, value]) => [
            key,
            key.toLowerCase().includes('authorization') ? '***' : value,
        ]),
    );

const stringifyAttachment = (value: unknown): string => JSON.stringify(value, null, 2);

const readRequestBody = (rawBody: string | null): unknown => {
    if (!rawBody) return undefined;
    try {
        return JSON.parse(rawBody) as unknown;
    } catch {
        return rawBody;
    }
};

test(
    'Intercept GET /mythology and patch it with a synthetic entity',
    { tag: '@mock' },
    async ({ page }) => {
        const { apiOrigin, mythologyUrl } = resolveApiUrls();
        const exchanges: MockExchange[] = [];
        let interceptedCalls = 0;

        await page.route(mythologyUrl, async (route) => {
            const request = route.request();

            if (request.method() !== 'GET') {
                await route.continue();
                return;
            }

            interceptedCalls += 1;

            const response = await route.fetch();
            const patchedBody = await response.json();

            const mockedHero = {
                id: 777,
                name: 'Mocked Hero',
                category: 'heroes',
                desc: 'Injected via Playwright route.fetch() patching technique.',
            };

            patchedBody["777"] = mockedHero;

            exchanges.push({
                label: 'Intercept and Patch GET mythology',
                request: {
                    body: readRequestBody(request.postData()),
                    headers: redactHeaders(request.headers()),
                    method: request.method(),
                    url: request.url(),
                },
                response: {
                    body: patchedBody,
                    headers: response.headers(),
                    status: response.status(),
                },
            });

            await route.fulfill({
                response,
                contentType: 'application/json',
                body: JSON.stringify(patchedBody),
            });
        });

        await page.goto(apiOrigin, { waitUntil: 'domcontentloaded' });

        const result = await test.step('Fetch patched data from browser', async () =>
            page.evaluate(async (url) => {
                const response = await fetch(url);
                return {
                    body: await response.json(),
                    status: response.status,
                };
            }, mythologyUrl)
        ) as any;

        expect(interceptedCalls).toBe(1);
        expect(result.status).toBe(200);

        const heroes = Object.values(result.body);

        const injectedHero = heroes.find((h: any) => h && h.name === 'Mocked Hero');
        expect(injectedHero).toBeDefined();

        for (const exchange of exchanges) {
            await allure.step(`Mock API: ${exchange.label}`, async (stepContext: StepContext) => {
                await stepContext.parameter('method', exchange.request.method);
                await stepContext.parameter('url', exchange.request.url);
                await stepContext.parameter('status', String(exchange.response.status));
                await allure.attachment(
                    'request',
                    stringifyAttachment(exchange.request),
                    'application/json',
                );
                await allure.attachment(
                    'response',
                    stringifyAttachment(exchange.response),
                    'application/json',
                );
            });
        }
    }
);