import { Injectable, NestMiddleware } from "@nestjs/common";
import { Request, Response } from "express";
import { SessionService } from "../services";

@Injectable()
export class SessionMiddleware implements NestMiddleware {
  constructor(private readonly session: SessionService) {}

  async use(req: Request, res: Response, next: () => void) {
    await this.handleSession(req, res);

    next();
  }

  private async handleSession(req: Request, res: Response) {
    const sessionId = this.session.getSessionIdFromCookie(req);

    if (!sessionId) {
      return this.session.init(res);
    }

    try {
      await this.session.initCache(sessionId);
    } catch {
      return this.session.init(res);
    }
  }
}
