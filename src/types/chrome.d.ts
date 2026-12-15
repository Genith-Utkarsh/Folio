declare namespace chrome {
  namespace runtime {
    const id: string;
    const lastError: { message?: string } | undefined;
    function getURL(path: string): string;
    function sendMessage<T = unknown, R = unknown>(message: T): Promise<R>;
    const onMessage: {
      addListener(
        callback: (
          message: any,
          sender: MessageSender,
          sendResponse: (response?: any) => void
        ) => boolean | void
      ): void;
    };
    interface MessageSender {
      tab?: tabs.Tab;
      frameId?: number;
      url?: string;
    }
  }

  namespace storage {
    interface StorageArea {
      get<T = Record<string, any>>(keys?: string | string[] | null): Promise<T>;
      set(items: Record<string, any>): Promise<void>;
      remove(keys: string | string[]): Promise<void>;
    }
    const local: StorageArea;
  }

  namespace tabs {
    interface Tab {
      id?: number;
      url?: string;
      title?: string;
      active?: boolean;
      windowId?: number;
    }
    interface QueryInfo {
      active?: boolean;
      currentWindow?: boolean;
    }
    function query(queryInfo: QueryInfo): Promise<Tab[]>;
    function create(createProperties: { url: string; active?: boolean }): Promise<Tab>;
    function reload(tabId: number): Promise<void>;
    function sendMessage<T = unknown, R = unknown>(tabId: number, message: T): Promise<R>;
    function captureVisibleTab(
      windowId?: number,
      options?: { format?: 'jpeg' | 'png'; quality?: number }
    ): Promise<string>;
    const onUpdated: {
      addListener(
        callback: (tabId: number, changeInfo: { status?: string }, tab: Tab) => void
      ): void;
      removeListener(
        callback: (tabId: number, changeInfo: { status?: string }, tab: Tab) => void
      ): void;
    };
  }

  namespace scripting {
    interface InjectionTarget {
      tabId: number;
      allFrames?: boolean;
      frameIds?: number[];
    }
    interface ExecutionResult<T = unknown> {
      frameId: number;
      result: T;
    }
    function executeScript<Args extends any[], Res>(injection: {
      target: InjectionTarget;
      func?: (...args: Args) => Res;
      args?: Args;
      files?: string[];
    }): Promise<ExecutionResult<Res>[]>;
    function insertCSS(injection: {
      target: InjectionTarget;
      files?: string[];
      css?: string;
    }): Promise<void>;
  }
}
