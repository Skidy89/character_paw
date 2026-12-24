import { fromNextWebToken, isRecord } from "../utils/utils";
import { parseResponse } from "./parser";

interface RequesterOptions {
  method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  includeAuthorization?: boolean;
  includeCookies?: boolean;
  body?: string;
  contentType?:
    | "application/json"
    | "application/x-www-form-urlencoded"
    | "multipart/form-data";
  formData?: Record<string, string | Blob>;
  fileFieldName?: string;
}

export class Requester {
  constructor(
    private authToken: string,
    private WebNextToken: string,
  ) {}
  updateAuthToken(token: string): void {
    if (!token.startsWith("Token ")) {
      throw new Error("Invalid token format");
    }
    this.authToken = token;
  }
  updateWebNextToken(token: string): void {
    const finalToken = fromNextWebToken(token);
    this.WebNextToken = finalToken;
  }
  requestFormData(data: Record<string, string | Blob>): FormData {
    const formData = new FormData();
    for (const [key, value] of Object.entries(data)) {
      formData.append(key, value);
    }
    return formData;
  }
  requestUrlEncoded(data: Record<string, string | Blob>): URLSearchParams {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(data)) {
      if (typeof value !== "string") {
        throw new Error(`"${key}" is a Blob: use multipart/form-data.`);
      }
      params.append(key, value);
    }
    return params;
  }
  async request(
    url: string,
    options: RequesterOptions,
  ): Promise<Response | Error> {
    const headers: Record<string, string> = {
      "User-Agent": "Character.AI",
      DNT: "1",
      "Sec-GPC": "1",
      Connection: "close",
      "Upgrade-Insecure-Requests": "1",
      "Sec-Fetch-Dest": "document",
      "Sec-Fetch-Mode": "navigate",
      "Sec-Fetch-Site": "none",
      "Sec-Fetch-User": "?1",
      TE: "trailers",
    };
    if (options.includeAuthorization) {
      headers["Authorization"] = this.authToken;
    }
    if (options.includeCookies) {
      headers["Cookie"] = `web-next-auth=${this.WebNextToken}`;
    }
    let body: string | FormData | URLSearchParams | undefined = options.body;
    if (options.formData) {
      body =
        options.contentType === "application/x-www-form-urlencoded"
          ? this.requestUrlEncoded(options.formData)
          : this.requestFormData(options.formData);
    }
    if (options.contentType && !(body instanceof FormData)) {
      headers["Content-Type"] = options.contentType;
    }
    const resp = await fetch(url, { method: options.method, headers, body });
    if (!resp.ok) {
      throw new Error(`HTTP error! status: ${resp.status}`);
    }

    return resp;
  }
  async requestJSON(
    url: string,
    options: RequesterOptions,
  ): Promise<Record<string, unknown>> {
    const response = await this.request(url, options);
    if (response instanceof Error) {
      throw new Error(`Request failed: ${response.message}`);
    }
    const data = await parseResponse(response);
    if (!isRecord(data)) {
      throw new Error("Invalid response: expected an object");
    }
    return data;
  }
}
